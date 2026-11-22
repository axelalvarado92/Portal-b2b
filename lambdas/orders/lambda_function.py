# lambdas/orders/lambda_function.py

import sys
import os
import traceback

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import json
import uuid
import boto3

from shared.db import get_connection
from shared.auth_utils import require_auth
from shared.utils import success, created, bad_request, not_found, server_error
from shared.schemas import validate_create_order

sqs = boto3.client("sqs")

QUEUE_URL = os.environ["QUEUE_URL"]


def create_order(user, body):

    customer_notes = body.get("customer_notes", "")

    error = validate_create_order(body)

    if error:
        return bad_request(error)

    company_id = body["company_id"]
    cart_id    = body["cart_id"]
    notes      = body.get("notes", "")

    conn = get_connection()
    cur = conn.cursor()

    try:

        # Obtenemos el prefijo de la compañía
        cur.execute("""
            SELECT order_prefix
            FROM companies
            WHERE id = %s
        """, [company_id])

        company_row = cur.fetchone()

        if not company_row:
            return not_found("Compañía no encontrada")

        order_prefix = company_row[0]

        if not order_prefix:
            return bad_request(
                "La compañía no tiene configurado un prefijo para pedidos"
            )

        # Obtenemos/incrementamos el contador de forma atómica
        cur.execute("""
            INSERT INTO company_order_counters (
                company_id,
                last_number
            )
            VALUES (%s, 1)
            ON CONFLICT (company_id)
            DO UPDATE SET
                last_number = company_order_counters.last_number + 1
            RETURNING last_number
        """, [company_id])

        order_number_row = cur.fetchone()

        order_sequence = order_number_row[0]

        order_number = f"{order_prefix}-{order_sequence:04d}"

        # Verificamos que el carrito exista, sea del usuario y esté abierto
        cur.execute("""
            SELECT id FROM carts
            WHERE id         = %s
              AND user_id    = %s
              AND company_id = %s
              AND status     = 'OPEN'
        """, [cart_id, user["id"], company_id])

        if not cur.fetchone():
            return not_found("Carrito no encontrado o ya fue procesado")

        # Traemos los items del carrito con precio actual
        cur.execute("""
            SELECT
                ci.product_id,
                p.name,
                p.code,
                ci.unit_price,
                ci.quantity,
                ci.observations,
                ci.variant_selection,
                pv.sku
            FROM cart_items ci
            INNER JOIN products p ON ci.product_id = p.id
            LEFT JOIN product_variants pv
                ON pv.id = (ci.variant_selection->>'variant_id')::uuid
            WHERE ci.cart_id = %s
        """, [cart_id])

        items = cur.fetchall()

        if not items:
            return bad_request("El carrito está vacío")

        # Calculamos el total
        total = sum(float(row[3]) * float(row[4]) for row in items)

        # Creamos el pedido
        order_id = str(uuid.uuid4())

        cur.execute("""
            INSERT INTO orders (
                id,
                order_number,
                user_id,
                company_id,
                cart_id,
                total_amount,
                status,
                notes,
                customer_notes
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'PENDING', %s, %s)
        """, [
            order_id,
            order_number,
            user["id"],
            company_id,
            cart_id,
            total,
            notes,
            customer_notes
        ])

        # Creamos los items del pedido
        for row in items:

            product_id, product_name, product_code, unit_price, quantity, observations, variant_selection, variant_sku = row

            variant_selection = dict(variant_selection or {})

            if variant_sku:
                variant_selection["variant_sku"] = variant_sku

            subtotal = float(unit_price) * float(quantity)

            cur.execute("""
                INSERT INTO order_items
                (
                    order_id,
                    product_id,
                    product_name,
                    product_code,
                    unit_price,
                    quantity,
                    subtotal,
                    observations,
                    variant_selection
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, [
                order_id,
                product_id,
                product_name,
                product_code,
                unit_price,
                quantity,
                subtotal,
                observations,
                json.dumps(variant_selection)
            ])

        # Cerramos el carrito
        cur.execute("""
            UPDATE carts
            SET status = 'CLOSED'
            WHERE id = %s
        """, [cart_id])

        conn.commit()

        # Disparamos el worker de notificaciones via SQS
        sqs.send_message(
            QueueUrl=QUEUE_URL,
            MessageBody=json.dumps({
                "event": "ORDER_CREATED",
                "order_id": order_id,
                "company_id": company_id,
                "user_id": user["id"]
            })
        )

        return created({
            "order_id": order_id,
            "order_number": order_number,
            "total": round(total, 2),
            "status": "PENDING"
        })

    except Exception:

        conn.rollback()

        print(traceback.format_exc())

        return server_error()

    finally:

        cur.close()
        conn.close()


def list_orders(user, params):

    company_id = params.get("company_id")

    conn = get_connection()
    cur  = conn.cursor()

    try:

        query = """
            SELECT 
                o.id,
                o.order_number,
                o.company_id,
                c.name AS company_name,
                o.total_amount,
                o.status,
                o.notes,
                o.customer_notes,
                o.created_at,
                EXISTS (
                    SELECT 1
                    FROM order_admin_history oah
                    WHERE oah.order_id = o.id
                      AND oah.action = 'CREATED'
                ) AS created_by_admin
            FROM orders o
            INNER JOIN companies c ON o.company_id = c.id
            WHERE o.user_id = %s
        """

        args = [user["id"]]

        if company_id:
            query += " AND o.company_id = %s"
            args.append(company_id)

        query += " ORDER BY o.created_at DESC"

        cur.execute(query, args)

        rows = cur.fetchall()

        orders = [
            {
                "id":           str(row[0]),
                "order_number":   row[1],
                "company_id":   str(row[2]),
                "company_name": row[3],
                "total_amount": float(row[4]),
                "status":       row[5],
                "notes":        row[6],
                "customer_notes": row[7],
                "created_at":   str(row[8]),
                "created_by_admin": row[9],
            }
            for row in rows
        ]

        return success(orders)

    except Exception:

        conn.rollback()

        print(traceback.format_exc())

        return server_error()

    finally:

        cur.close()


def get_order(user, order_id):

    conn = get_connection()
    cur  = conn.cursor()

    try:

        cur.execute("""
            SELECT 
                o.id,
                o.order_number,
                o.company_id,
                c.name AS company_name,
                o.total_amount,
                o.status,
                o.notes,
                o.customer_notes,
                o.created_at,
            
                u.full_name,
                u.email,
                u.business_name,
                u.cuit,
                u.condicion_fiscal,
                u.delivery_method,
                u.carrier_name,
                u.carrier_phone,
                u.delivery_address,
                u.direccion_entrega,
                u.direccion_transporte,
                EXISTS (
                    SELECT 1
                    FROM order_admin_history oah
                    WHERE oah.order_id = o.id
                      AND oah.action = 'CREATED'
                ) AS created_by_admin
            
            FROM orders o
            
            INNER JOIN companies c
                ON o.company_id = c.id
            
            INNER JOIN users u
                ON o.user_id = u.id
            
            WHERE o.id = %s
              AND o.user_id = %s
        """, [order_id, user["id"]])

        row = cur.fetchone()

        if not row:
            return not_found("Pedido no encontrado")

        # Traemos los items del pedido
        cur.execute("""
            SELECT 
                oi.product_id,
                oi.product_name,
                oi.product_code,
                oi.unit_price,
                oi.quantity,
                oi.subtotal,
                oi.observations,
                oi.variant_selection,
                COALESCE(
                    oi.variant_selection->>'variant_sku',
                    pv.sku
                ) AS variant_sku
            FROM order_items oi
            LEFT JOIN product_variants pv
                ON pv.id = (oi.variant_selection->>'variant_id')::uuid
            WHERE oi.order_id = %s
        """, [order_id])

        item_rows = cur.fetchall()

        items = [
            {
                "product_id": str(item[0]) if item[0] else None,
                "product_name": item[1],
                "product_code": item[2],
                "unit_price": float(item[3]),
                "quantity": float(item[4]),
                "subtotal": float(item[5]),
                "observations": item[6],
                "variant_selection": item[7] if item[7] else {},
                "variant_sku": item[8], 
            }
            for item in item_rows
        ]

        return success({
            "id":                 str(row[0]),
            "order_number":       row[1],
            "company_id":         str(row[2]),
            "company_name":       row[3],
            "total_amount":       float(row[4]),
            "status":             row[5],
            "notes":              row[6],
            "customer_notes":     row[7],
            "created_at":         str(row[8]),
        
            "customer_name":      row[9],
            "customer_email":     row[10],
            "business_name":      row[11],
            "cuit":               row[12],
            "condicion_fiscal":   row[13],
            "delivery_method":    row[14],
            "carrier_name":       row[15],
            "carrier_phone":      row[16],
            "delivery_address":   row[17],
            "direccion_entrega":  row[18],
            "direccion_transporte": row[19],
            "created_by_admin": row[20], 

        
            "items":              items
        })
    except Exception:

        conn.rollback()

        print(traceback.format_exc())

        return server_error()

    finally:

        cur.close()


def get_order_history(user, order_id):

    conn = get_connection()
    cur = conn.cursor()

    try:
        # Verificar que el pedido pertenezca al usuario autenticado.
        cur.execute("""
            SELECT 1
            FROM orders
            WHERE id = %s
              AND user_id = %s
        """, [order_id, user["id"]])

        if not cur.fetchone():
            return not_found("Pedido no encontrado")

        cur.execute("""
            SELECT
                id,
                action,
                created_at,
                before_data,
                after_data
            FROM order_admin_history
            WHERE order_id = %s
            ORDER BY created_at ASC, id ASC
        """, [order_id])

        rows = cur.fetchall()
        history = []

        for row in rows:
            before_data = row[3]
            after_data = row[4]

            if isinstance(before_data, str):
                try:
                    before_data = json.loads(before_data)
                except json.JSONDecodeError:
                    before_data = None

            if isinstance(after_data, str):
                try:
                    after_data = json.loads(after_data)
                except json.JSONDecodeError:
                    after_data = None

            history.append({
                "id": str(row[0]),
                "action": row[1],
                "created_at": str(row[2]) if row[2] else None,
                "before_data": before_data,
                "after_data": after_data
            })

        return success({
            "order_id": str(order_id),
            "history": history
        })

    except Exception:
        conn.rollback()
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()
        conn.close()


def request_cancel_order(user, order_id):

    conn = get_connection()
    cur  = conn.cursor()

    try:

        cur.execute("""
            SELECT status FROM orders
            WHERE id = %s AND user_id = %s
        """, [order_id, user["id"]])

        row = cur.fetchone()

        if not row:
            return not_found("Pedido no encontrado")

        current_status = row[0]

        if current_status != "PENDING":
            return bad_request("Solo se puede solicitar cancelación de pedidos pendientes")

        cur.execute("""
            UPDATE orders
            SET status = 'CANCEL_REQUESTED'
            WHERE id = %s
        """, [order_id])

        conn.commit()

        return success({"message": "Cancelación solicitada"})

    except Exception:
        conn.rollback()
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()

def handler(event, context):

    method = event["requestContext"]["http"]["method"]

    user, error = require_auth(event)

    if error:
        return error

    try:

        path_params = event.get("pathParameters") or {}
        order_id    = path_params.get("id")
        path        = event["requestContext"]["http"]["path"]


        # POST /orders
        if method == "POST":

            body = json.loads(event.get("body") or "{}")

            return create_order(user, body)
        
        # PATCH /orders/{id}/request-cancel
        elif method == "PATCH" and order_id and path.endswith("/request-cancel"):
            
            return request_cancel_order(user, order_id)


        # GET /orders/{id}/history
        elif method == "GET" and order_id and path.endswith("/history"):
        
            return get_order_history(user, order_id)
        
        # GET /orders/{id}
        elif method == "GET" and order_id:
        
            return get_order(user, order_id)

        # GET /orders
        elif method == "GET":

            params = event.get("queryStringParameters") or {}

            return list_orders(user, params)

        else:

            return bad_request("Método no permitido")

    except Exception:

        print(traceback.format_exc())

        return server_error()