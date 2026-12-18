import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import json
import boto3
import uuid
import math
import secrets
import string
import datetime
import traceback
import re
import unicodedata
from decimal import Decimal, InvalidOperation

from shared.db import get_connection
from shared.auth_utils import require_admin
from shared.utils import success, created, bad_request, not_found, server_error
from shared.schemas import (
    validate_create_user,
    validate_create_company,
    validate_update_company,
    validate_create_product,
    validate_update_product
)

from io import BytesIO
from xml.sax.saxutils import escape
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

cognito             = boto3.client("cognito-idp")
USER_POOL_ID        = os.environ["USER_POOL_ID"]
BUSINESS_NAME       = os.environ["BUSINESS_NAME"]
EMAIL_FROM          = os.environ["EMAIL_FROM"]
ORDER_EMAIL_FROM    = os.environ["ORDER_EMAIL_FROM"]
REPLY_TO_EMAIL      = os.environ.get("REPLY_TO_EMAIL", "").strip()
LOGIN_URL           = os.environ["LOGIN_URL"]
LOGO_URL            = os.environ["LOGO_URL"]
FORGOT_PASSWORD_URL = os.environ["FORGOT_PASSWORD_URL"]
LOGO_INITIALS       = os.environ["LOGO_INITIALS"]
ses                 = boto3.client("ses", region_name="sa-east-1")

#############################################################
#                FUNCION PARA EVITAR VALOR NaN
#############################################################
def safe_float(value):
    if value is None:
        return None
    try:
        f = float(value)
        if math.isnan(f) or math.isinf(f):
            return None
        return f
    except (TypeError, ValueError):
        return None

# =========================================================
# USERS
# =========================================================

def list_users():
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            u.id, u.email, u.full_name, u.phone,
            u.business_name, u.cuit, u.condicion_fiscal,
            u.direccion, u.direccion_entrega, u.direccion_transporte,
            u.ciudad, u.provincia,
            u.telefono_oficina, u.telefono_adicional,
            u.mail_adicional,
            u.delivery_method, u.carrier_name, u.carrier_phone, u.delivery_address,
            u.role, u.is_active, u.created_at,
            c.id, c.name
        FROM users u
        LEFT JOIN user_companies uc ON uc.user_id = u.id
        LEFT JOIN companies c ON c.id = uc.company_id
        ORDER BY u.created_at DESC
    """)
    
    rows = cur.fetchall()
    cur.close()
    conn.close()
    
    users_map = {}
    for r in rows:
        user_id = str(r[0])
        if user_id not in users_map:
            users_map[user_id] = {
                "id": user_id, "email": r[1], "full_name": r[2], "phone": r[3],
                "business_name": r[4], "cuit": r[5], "condicion_fiscal": r[6],
                "direccion": r[7], "direccion_entrega": r[8], "direccion_transporte": r[9],
                "ciudad": r[10], "provincia": r[11],
                "telefono_oficina": r[12], "telefono_adicional": r[13],
                "mail_adicional": r[14],
                "delivery_method": r[15], "carrier_name": r[16],
                "carrier_phone": r[17], "delivery_address": r[18],
                "role": r[19], "is_active": r[20], "created_at": str(r[21]),
                "companies": []
            }
        if r[22] is not None:
            users_map[user_id]["companies"].append({"id": str(r[22]), "name": r[23]})
    
    return success(list(users_map.values()))

def create_user(body):

    error = validate_create_user(body)
    if error: return bad_request(error)
    
    email = body["email"].strip().lower()
    full_name = body["full_name"]
    role = body["role"]
    
    phone = body.get("phone")
    business_name = body.get("business_name")
    
    cuit = body.get("cuit")
    condicion_fiscal = body.get("condicion_fiscal")

    delivery_method = body.get("delivery_method")
    carrier_name = body.get("carrier_name")
    carrier_phone = body.get("carrier_phone")
    delivery_address = body.get("delivery_address")
    
    direccion = body.get("direccion")
    direccion_entrega = body.get("direccion_entrega")
    direccion_transporte = body.get("direccion_transporte")
    
    ciudad = body.get("ciudad")
    provincia = body.get("provincia")
    
    telefono_oficina = body.get("telefono_oficina")
    telefono_adicional = body.get("telefono_adicional")
    
    mail_adicional = body.get("mail_adicional")
    
    companies = body.get("companies", [])

    if role not in ["admin", "customer"]:
        return bad_request("Rol inválido")

    # ─────────────────────────────
    # 1. Crear usuario en Cognito
    # ─────────────────────────────
    temp_password = generate_temporary_password()

    try:
        response = cognito.admin_create_user(
            UserPoolId=USER_POOL_ID,
            Username=email,
            TemporaryPassword=temp_password,
            UserAttributes=[
                {"Name": "email", "Value": email},
                {"Name": "name", "Value": full_name},
                {"Name": "custom:role", "Value": role},
                {"Name": "email_verified", "Value": "true"}
            ],
            MessageAction="SUPPRESS"
        )
        cognito_sub = response['User']['Username']
        
    except cognito.exceptions.UsernameExistsException:
        return bad_request("El usuario ya existe en Cognito")
    except Exception as e:
        return server_error(f"Error creando usuario en Cognito: {str(e)}")

    # ─────────────────────────────
    # 2. Persistir en Postgres
    # ─────────────────────────────
    conn = None
    cur = None

    try:
        conn = get_connection()
        cur = conn.cursor()

        # 💡 18 columnas, 18 placeholders, 18 valores
        cur.execute("""
            INSERT INTO users (
                id, email, full_name, phone, business_name, cuit,
                condicion_fiscal,
                delivery_method, carrier_name, carrier_phone, delivery_address,
                direccion, direccion_entrega, direccion_transporte,
                ciudad, provincia,
                telefono_oficina, telefono_adicional, mail_adicional,
                role, is_active, cognito_sub
            )
            VALUES (
                %s,%s,%s,%s,
                %s,%s,%s,
                %s,%s,%s,%s,
                %s,%s,%s,
                %s,%s,
                %s,%s,%s,
                %s,%s,%s
            )
            ON CONFLICT (id) DO UPDATE
            SET
                email = EXCLUDED.email,
                full_name = EXCLUDED.full_name,
                phone = EXCLUDED.phone,
                business_name = EXCLUDED.business_name,
                cuit = EXCLUDED.cuit,
                condicion_fiscal = EXCLUDED.condicion_fiscal,
                delivery_method = EXCLUDED.delivery_method,
                carrier_name = EXCLUDED.carrier_name,
                carrier_phone = EXCLUDED.carrier_phone,
                delivery_address = EXCLUDED.delivery_address,
                direccion = EXCLUDED.direccion,
                direccion_entrega = EXCLUDED.direccion_entrega,
                direccion_transporte = EXCLUDED.direccion_transporte,
                ciudad = EXCLUDED.ciudad,
                provincia = EXCLUDED.provincia,
                telefono_oficina = EXCLUDED.telefono_oficina,
                telefono_adicional = EXCLUDED.telefono_adicional,
                mail_adicional = EXCLUDED.mail_adicional,
                role = EXCLUDED.role,
                cognito_sub = EXCLUDED.cognito_sub
        """, [
            cognito_sub, email, full_name, phone,
            business_name, cuit, condicion_fiscal,
        
            delivery_method,
            carrier_name,
            carrier_phone,
            delivery_address,
        
            direccion,
            direccion_entrega,
            direccion_transporte,
        
            ciudad,
            provincia,
        
            telefono_oficina,
            telefono_adicional,
            mail_adicional,
        
            role,
            True,
            cognito_sub
        ])

        # Relación con companies
        for company_id in companies:
            cur.execute("""
                INSERT INTO user_companies (user_id, company_id)
                VALUES (%s, %s)
                ON CONFLICT DO NOTHING
            """, [cognito_sub, company_id])

        conn.commit()

    except Exception as e:
        if conn:
            conn.rollback()

        # Rollback de Cognito si falla la base de datos
        try:
            cognito.admin_delete_user(
                UserPoolId=USER_POOL_ID,
                Username=email
            )
        except Exception:
            pass

        return server_error(f"Error guardando en base de datos: {str(e)}")

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()

    return created({
        "id": cognito_sub,
        "email": email,
        "full_name": full_name,
        "role": role,
        "temporary_password": temp_password
    })



def update_user(user_id, body):
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("SELECT id, cognito_sub, email FROM users WHERE id = %s", [user_id])
    row = cur.fetchone()
    print(f"ROW: {row}")  # temporal para debug

    if not row:
        return not_found("Usuario no encontrado")

    db_user_id = row[0]

    if str(db_user_id) != str(user_id):
        cur.close()
        conn.close()
        return server_error(
            "La identidad del usuario no coincide con el registro solicitado"
        )
    
    cognito_sub = row[1]

    if not cognito_sub:
        cur.close()
        conn.close()
        return server_error("El usuario no tiene cognito_sub asociado")

    # 1. Actualizar campos en Postgres (SQL Dinámico)
    # Lista de campos permitidos que vienen en el body
    allowed_fields = [
        "is_active",
        "role",
        "full_name",
        "phone",
    
        "business_name",
        "cuit",
        "condicion_fiscal",
    
        "direccion",
        "direccion_entrega",
        "direccion_transporte",
    
        "ciudad",
        "provincia",
    
        "telefono_oficina",
        "telefono_adicional",
    
        "mail_adicional",
    
        "delivery_method",
        "carrier_name",
        "carrier_phone",
        "delivery_address"
    ]
    updates = []
    args = []

    for field in allowed_fields:
        if field in body:
            updates.append(f"{field} = %s")
            args.append(body[field])

    new_email = body.get("email")

    if new_email is not None:
        new_email = new_email.strip().lower()
    
        if not new_email or "@" not in new_email:
            cur.close()
            conn.close()
            return bad_request("El email no es válido")
    
        current_email = row[2]
    
        if current_email:
            current_email = current_email.strip().lower()
    
        if new_email == current_email:
            new_email = None

    if new_email is not None:
        cur.execute("""
            SELECT id
            FROM users
            WHERE LOWER(email) = LOWER(%s)
              AND id <> %s
            LIMIT 1
        """, [new_email, user_id])
    
        if cur.fetchone():
            cur.close()
            conn.close()
            return bad_request(
                "El email ya está asociado a otro usuario"
            )
    
    if updates:
        args.append(user_id)
        query = f"UPDATE users SET {', '.join(updates)} WHERE id = %s"
        cur.execute(query, args)

    # 2. Sincronizar atributos con Cognito
    cognito_attributes = []

    if "full_name" in body:
        cognito_attributes.append({
            "Name": "name",
            "Value": body["full_name"]
        })
    
    if "role" in body:
        cognito_attributes.append({
            "Name": "custom:role",
            "Value": body["role"]
        })
    
    if new_email is not None:
        cognito_attributes.extend([
            {
                "Name": "email",
                "Value": new_email
            },
            {
                "Name": "email_verified",
                "Value": "true"
            }
        ])

    if cognito_attributes:
        try:
            cognito.admin_update_user_attributes(
                UserPoolId=USER_POOL_ID,
                Username=cognito_sub,
                UserAttributes=cognito_attributes
            )
    
        except cognito.exceptions.UsernameExistsException:
            cur.close()
            conn.close()
            return bad_request("El email ya está asociado a otro usuario en Cognito")
    
        except cognito.exceptions.InvalidParameterException as e:
            print(f"Parámetro inválido en Cognito: {e}")
            cur.close()
            conn.close()
            return bad_request("Los datos enviados no son válidos para Cognito")
    
        except Exception as e:
            print(f"Error actualizando Cognito: {e}")
            cur.close()
            conn.close()
            return server_error("No se pudo actualizar el usuario en Cognito")

    if new_email is not None:
        cur.execute("""
            UPDATE users
            SET email = %s
            WHERE id = %s
        """, [new_email, user_id])
     
        if cur.rowcount != 1:
            conn.rollback()
     
            print(
                f"⚠️ DESINCRONIZACIÓN COGNITO/DB: "
                f"user_id={user_id}, "
                f"cognito_sub={cognito_sub}, "
                f"new_email={new_email}"
            )
     
            cur.close()
            conn.close()
     
            return server_error(
                "Cognito fue actualizado, pero no se pudo sincronizar el usuario en la base de datos"
            )

    # 3. Lógica específica de estados (disable/enable)
    if "is_active" in body:
        if body["is_active"]:
            cognito.admin_enable_user(UserPoolId=USER_POOL_ID, Username=cognito_sub)
        else:
            cognito.admin_disable_user(UserPoolId=USER_POOL_ID, Username=cognito_sub)

    # 4. Lógica de empresas (esto ya lo tenías)
    if "companies" in body:
        cur.execute("DELETE FROM user_companies WHERE user_id = %s", [user_id])
        for company_id in body["companies"]:
            cur.execute("INSERT INTO user_companies (user_id, company_id) VALUES (%s, %s) ON CONFLICT DO NOTHING", [user_id, company_id])

    try:
        conn.commit()
    
    except Exception as e:
        conn.rollback()
    
        print(f"Error haciendo commit de usuario: {e}")
    
        cur.close()
        conn.close()
    
        return server_error(
            "No se pudo guardar la actualización del usuario"
        )
    
    cur.close()
    conn.close()
    
    return success({
        "message": "Usuario actualizado correctamente",
        "email_changed": new_email is not None,
        "email": new_email if new_email is not None else row[2]
    })

# =========================================================
# COMPANIES
# =========================================================

def list_companies():
    conn = get_connection()
    cur = conn.cursor()
    # Si esta función debe listar TODAS las empresas para el admin, quita el WHERE user_id
    cur.execute("""
        SELECT id, name, logo_url, description, contact_email, 
               nombre_fantasia, cuit, condicion_fiscal, direccion, 
               ciudad, provincia, telefono_oficina, telefono_adicional, mail_adicional
        FROM companies
        ORDER BY name ASC
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return success([
        {
            "id": str(r[0]), "name": r[1], "logo_url": r[2], "description": r[3],
            "contact_email": r[4], "nombre_fantasia": r[5], "cuit": r[6],
            "condicion_fiscal": r[7], "direccion": r[8], "ciudad": r[9],
            "provincia": r[10], "telefono_oficina": r[11],
            "telefono_adicional": r[12], "mail_adicional": r[13]
        } for r in rows
    ])

def generate_company_order_prefix(cur, company_name):
    # Normalizar el nombre comercial y eliminar términos legales.
    legal_terms = {
        "SA", "SRL", "SAS", "SCA", "SC",
        "SOCIEDAD", "ANONIMA", "LIMITADA"
    }

    words = []

    for raw_word in str(company_name).strip().split():
        normalized = unicodedata.normalize(
            "NFKD", raw_word
        ).encode("ascii", "ignore").decode("ascii")

        word = re.sub(r"[^A-Za-z0-9]", "", normalized).upper()

        if not word or word in legal_terms:
            continue

        # Conservar siglas escritas en mayúsculas, como MM.
        is_acronym = raw_word.isupper() and len(word) > 1

        words.append({
            "value": word,
            "width": min(len(word), len(word) if is_acronym else 1)
        })

    if not words:
        raise ValueError("No se pudo generar un prefijo desde el nombre comercial")

    # Bloqueo transaccional para evitar que dos creaciones
    # simultáneas seleccionen el mismo prefijo.
    cur.execute("SELECT pg_advisory_xact_lock(73421, 1)")

    # Para nombres de una palabra, comenzar con hasta 5 letras.
    if len(words) == 1:
        words[0]["width"] = min(5, len(words[0]["value"]))

    while True:
        candidate = "".join(
            word["value"][:word["width"]]
            for word in words
        )

        if len(candidate) <= 10:
            cur.execute(
                "SELECT 1 FROM companies WHERE order_prefix = %s LIMIT 1",
                [candidate]
            )

            if not cur.fetchone():
                return candidate

        # Ampliar progresivamente la abreviatura.
        expanded = False

        for word in words:
            if word["width"] < len(word["value"]):
                word["width"] += 1
                expanded = True

                candidate = "".join(
                    item["value"][:item["width"]]
                    for item in words
                )

                if len(candidate) <= 10:
                    cur.execute(
                        "SELECT 1 FROM companies WHERE order_prefix = %s LIMIT 1",
                        [candidate]
                    )

                    if not cur.fetchone():
                        return candidate

        if not expanded:
            raise ValueError(
                "No se pudo generar un prefijo único de hasta 10 caracteres"
            )

def create_company(body):
    conn = get_connection()
    cur = conn.cursor()

    try:
        order_prefix = generate_company_order_prefix(cur, body["name"])

        cur.execute("""
            INSERT INTO companies (
                name, order_prefix, business_name, tax_id, logo_url, description,
                contact_email, notification_emails, whatsapp_phone, nombre_fantasia,
                cuit, condicion_fiscal, direccion, ciudad, provincia,
                telefono_oficina, telefono_adicional, mail_adicional
            ) VALUES (
                %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
            )
            RETURNING id
        """, [
            body["name"], order_prefix,
            body.get("business_name"), body.get("tax_id"),
            body.get("logo_url"), body.get("description"),
            body.get("contact_email"), body.get("notification_emails", []),
            body.get("whatsapp_phone"), body.get("nombre_fantasia"),
            body.get("cuit"), body.get("condicion_fiscal"),
            body.get("direccion"), body.get("ciudad"),
            body.get("provincia"), body.get("telefono_oficina"),
            body.get("telefono_adicional"), body.get("mail_adicional")
        ])

        company_id = cur.fetchone()[0]

        for customer_id in body.get("customers", []):
            cur.execute("""
                INSERT INTO user_companies (user_id, company_id)
                SELECT id, %s
                FROM users
                WHERE id = %s
                  AND role = 'customer'
                ON CONFLICT DO NOTHING
            """, [company_id, customer_id])
        
        conn.commit()

        return created({
            "id": str(company_id),
            "order_prefix": order_prefix
        })

    except Exception:
        conn.rollback()
        traceback.print_exc()
        return server_error("Error al crear la empresa")

    finally:
        cur.close()
        conn.close()

def update_company(company_id, body):
    conn = get_connection()
    cur = conn.cursor()

    allowed = [
        "name", "business_name", "tax_id", "logo_url", "description",
        "contact_email", "is_active", "notification_emails", "whatsapp_phone",
        "nombre_fantasia", "cuit", "condicion_fiscal", "direccion",
        "ciudad", "provincia", "telefono_oficina", "telefono_adicional",
        "mail_adicional",
        "promotion_enabled", "promotion_title", "promotion_description"
    ]

    try:
        updates = []
        args = []

        for field in allowed:
            if field in body:
                updates.append(f"{field} = %s")
                args.append(body[field])

        if updates:
            args.append(company_id)

            cur.execute(f"""
                UPDATE companies
                SET {', '.join(updates)}
                WHERE id = %s
            """, args)

            if cur.rowcount == 0:
                conn.rollback()
                return not_found("Empresa no encontrada", 404)

        else:
            cur.execute(
                "SELECT id FROM companies WHERE id = %s",
                [company_id]
            )

            if not cur.fetchone():
                return not_found("Empresa no encontrada", 404)

        if "customers" in body:
            cur.execute("""
                DELETE FROM user_companies
                WHERE company_id = %s
            """, [company_id])

            for customer_id in body["customers"]:
                cur.execute("""
                    INSERT INTO user_companies (user_id, company_id)
                    SELECT id, %s
                    FROM users
                    WHERE id = %s
                      AND role = 'customer'
                    ON CONFLICT DO NOTHING
                """, [company_id, customer_id])

        conn.commit()

        return success({"message": "Empresa actualizada"})

    except Exception:
        conn.rollback()
        traceback.print_exc()
        return server_error("Error al actualizar la empresa")

    finally:
        cur.close()
        conn.close()

def get_company(company_id):

    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        SELECT

            id,
            name,
            business_name,
            tax_id,

            nombre_fantasia,
            condicion_fiscal,

            logo_url,
            description,

            contact_email,
            mail_adicional,

            direccion,

            ciudad,
            provincia,

            telefono_oficina,
            telefono_adicional,

            whatsapp_phone,

            notification_emails,

            is_active,

            promotion_enabled,
            promotion_title,
            promotion_description

        FROM companies

        WHERE id=%s

    """, [company_id])

    row = cur.fetchone()

    if not row:
        cur.close()
        conn.close()
        return not_found("Empresa no encontrada")
    
    cur.execute("""
        SELECT user_id
        FROM user_companies
        WHERE company_id = %s
    """, [company_id])
    
    customer_ids = [str(r[0]) for r in cur.fetchall()]
    
    cur.close()
    conn.close()

    return success({

        "id": str(row[0]),

        "name": row[1],

        "business_name": row[2],

        "tax_id": row[3],

        "nombre_fantasia": row[4],

        "condicion_fiscal": row[5],

        "logo_url": row[6],

        "description": row[7],

        "contact_email": row[8],

        "mail_adicional": row[9],

        "direccion": row[10],

        "ciudad": row[11],

        "provincia": row[12],

        "telefono_oficina": row[13],

        "telefono_adicional": row[14],

        "whatsapp_phone": row[15],

        "notification_emails": row[16],

        "is_active": row[17],
        
        "promotion_enabled": row[18],
        "promotion_title": row[19],
        "promotion_description": row[20],
        "customers": customer_ids
        
        })

def delete_company(company_id):

    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        UPDATE companies SET is_active = false WHERE id = %s
    """, [company_id])

    conn.commit()

    if cur.rowcount == 0:
        cur.close()
        return not_found("Empresa no encontrada")

    cur.close()
    conn.close()

    return success({"message": "Empresa desactivada"})

# =========================================================
# PRODUCTS
# =========================================================

def list_products(params):
    company_id = params.get("company_id")
    search = params.get("search", "").strip()

    page = int(params.get("page", 1))
    limit = int(params.get("limit", 12))
    offset = (page - 1) * limit

    conn = get_connection()
    cur = conn.cursor()

    count_query = """
        SELECT COUNT(*)
        FROM products p
        WHERE 1 = 1
    """
    
    count_args = []
    
    if company_id:
        count_query += " AND p.company_id = %s"
        count_args.append(company_id)
    
    if search:
        count_query += """
            AND (
                p.name ILIKE %s
                OR p.code ILIKE %s
            )
        """
    
        count_args.extend([
            f"%{search}%",
            f"%{search}%"
        ])

    cur.execute(count_query, count_args)
    total = cur.fetchone()[0]

    query = """
        SELECT
            p.id,
            p.code,
            p.name,
            p.is_active,
            p.image_url,
            p.has_variants,
    
            c.id,
            c.name
    
        FROM products p
    
        INNER JOIN companies c
            ON c.id = p.company_id
    
        WHERE 1 = 1
    """

    args = []

    if company_id:
        query += " AND p.company_id = %s"
        args.append(company_id)
    
    if search:
        query += """
            AND (
                p.name ILIKE %s
                OR p.code ILIKE %s
            )
        """
    
        args.extend([
            f"%{search}%",
            f"%{search}%"
        ])
    
    query += " ORDER BY p.name LIMIT %s OFFSET %s"
    
    args.append(limit)
    args.append(offset)
    
    cur.execute(query, args)
    rows = cur.fetchall()

    product_ids = [row[0] for row in rows]

    variants_by_product = {}
    
    if product_ids:
        cur.execute("""
            SELECT
                id,
                product_id,
                sku,
                price,
                stock,
                attributes,
                is_active
            FROM product_variants
            WHERE product_id = ANY(%s::uuid[])
            ORDER BY created_at
        """, [product_ids])
    
        variant_rows = cur.fetchall()
    
        for variant_row in variant_rows:
    
            attributes = variant_row[5]
    
            if isinstance(attributes, str):
                try:
                    attributes = json.loads(attributes)
                except Exception:
                    attributes = {}
    
            if attributes is None:
                attributes = {}
    
            variant = {
                "id": str(variant_row[0]),
                "sku": variant_row[2],
                "price": safe_float(variant_row[3]),
                "stock": variant_row[4],
                "attributes": attributes,
                "is_active": variant_row[6]
            }
    
            variants_by_product.setdefault(
                variant_row[1],
                []
            ).append(variant)

    cur.close()
    conn.close()

    products = []
    
    for row in rows:

        variants = variants_by_product.get(row[0], [])
    
        products.append({
    
            "id": str(row[0]),
            "code": row[1],
            "name": row[2],
            "is_active": row[3],
            "image_url": row[4],
            "has_variants": row[5],
    
            "company": {
                "id": str(row[6]),
                "name": row[7]
            },
    
            "default_variant": variants[0] if variants else None,
    
            "variants": variants
    
        })

    return success({
        "products": products,
        "page": page,
        "limit": limit,
        "total": total,
        "total_pages": (total + limit - 1) // limit
    })

def get_product(product_id):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        SELECT
            p.id,
            p.code,
            p.name,
            p.description,
            p.image_url,
            p.is_active,
            p.has_variants,
            p.category_id,
            p.company_id
        
        FROM products p
        
        WHERE p.id = %s
    """, [product_id])
    row = cur.fetchone()

    if not row:
        return not_found("Producto no encontrado")

    cur.execute("""
        SELECT
            id,
            sku,
            price,
            stock,
            attributes,
            is_active
    
        FROM product_variants
    
        WHERE product_id = %s
    
        ORDER BY created_at
    """, [product_id])
    
    variant_rows = cur.fetchall()

    variants = []

    for variant in variant_rows:
    
        attributes = variant[4]
    
        if isinstance(attributes, str):
            try:
                attributes = json.loads(attributes)
            except:
                attributes = {}
    
        if attributes is None:
            attributes = {}
    
        variants.append({
    
            "id": str(variant[0]),
            "sku": variant[1],
            "price": safe_float(variant[2]),
            "stock": variant[3],
            "attributes": attributes,
            "is_active": variant[5]
    
        })

    return success({

        "id": str(row[0]),
        "code": row[1],
        "name": row[2],
        "description": row[3],
        "image_url": row[4],
        "is_active": row[5],
        "has_variants": row[6],
    
        "category_id": str(row[7]) if row[7] else None,
        "company_id": str(row[8]) if row[8] else None,
    
        "variants": variants
    
    })

def create_product(body):
    error = validate_create_product(body)
    if error:
        return bad_request(error)

    code = body.get("code")
    if not code:
        code = f"PROD-{uuid.uuid4().hex[:8]}"

    conn = get_connection()
    cur = conn.cursor()

    product_id = cur.fetchone()[0]

    variants = body.get("variants", [])

    if not variants:
        variants = [{
            "sku": body.get("sku"),
            "price": body.get("price"),
            "stock": 0,
            "attributes": {},
            "is_active": True
        }]
    
    active_variants = [
        variant
        for variant in variants
        if variant.get("is_active", True)
    ]
    
    has_variants = len(active_variants) > 1

    cur.execute("""
            INSERT INTO products(
            company_id,
            category_id,
            code,
            name,
            description,
            image_url,
            is_active,
            has_variants
            )
            RETURNING id
        """, [
            
            body["company_id"],
            body.get("category_id"),
            code,
            body["name"],
            body.get("description"),
            body.get("image_url"),
            body.get("is_active", True),
            has_variants
            
        ])
    
    for variant in variants:
    
        cur.execute("""
            INSERT INTO product_variants (
                product_id,
                sku,
                price,
                stock,
                attributes,
                is_active
            )
            VALUES (%s, %s, %s, %s, %s, %s)
        """, [
            product_id,
            variant.get("sku"),
            variant.get("price"),
            variant.get("stock", 0),
            json.dumps(variant.get("attributes", {})),
            variant.get("is_active", True)
        ])

    conn.commit()
    cur.close()
    conn.close()

    return created({"id": str(product_id)})


def update_product(product_id, body):
    print("DEBUG: Body recibido en el update:", body)
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("SELECT id FROM products WHERE id = %s", [product_id])
    if not cur.fetchone():
        return not_found("Producto no encontrado")

    allowed = [
        "name",
        "code",
        "description",
        "image_url",
        "is_active"
    ]

    updates = []
    args = []

    for f in allowed:

        if f in body and body[f] is not None:
            updates.append(f"{f} = %s")
            args.append(body[f])

    if updates:

        args.append(product_id)
    
        cur.execute(f"""
            UPDATE products
            SET {', '.join(updates)},
                updated_at = now()
            WHERE id = %s
        """, args)

    variants = body.get("variants", [])

    incoming_variant_ids = {
        variant.get("id")
        for variant in variants
        if variant.get("id")
    }

    cur.execute("""
        SELECT id
        FROM product_variants
        WHERE product_id = %s
          AND is_active = true
    """, [product_id])
    
    existing_variant_ids = {
        str(row[0])
        for row in cur.fetchall()
    }

    removed_variant_ids = existing_variant_ids - incoming_variant_ids

    if removed_variant_ids:

        cur.execute("""
            UPDATE product_variants
            SET
                is_active = false,
                updated_at = now()
            WHERE product_id = %s
              AND id = ANY(%s::uuid[])
        """, [
            product_id,
            list(removed_variant_ids)
        ])


    for variant in variants:
    
        variant_id = variant.get("id")

        sku = variant.get("sku")
        price = variant.get("price")
        stock = variant.get("stock", 0)
        attributes = variant.get("attributes", {})
        is_active = variant.get("is_active", True)
        
        if variant_id:
        
            cur.execute("""
                UPDATE product_variants
                SET
                    sku = %s,
                    price = %s,
                    stock = %s,
                    attributes = %s,
                    is_active = %s,
                    updated_at = now()
                WHERE id = %s
                  AND product_id = %s
            """, (
                sku,
                price,
                stock,
                json.dumps(attributes),
                is_active,
                variant_id,
                product_id
            ))
        
        else:
        
            cur.execute("""
                INSERT INTO product_variants (
                    product_id,
                    sku,
                    price,
                    stock,
                    attributes,
                    is_active
                )
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                product_id,
                sku,
                price,
                stock,
                json.dumps(attributes),
                is_active
            ))

    cur.execute("""
        SELECT COUNT(*)
        FROM product_variants
        WHERE product_id = %s
          AND is_active = true
    """, [product_id])
    
    active_variant_count = cur.fetchone()[0]
    
    has_variants = active_variant_count > 1
    
    cur.execute("""
        UPDATE products
        SET
            has_variants = %s,
            updated_at = now()
        WHERE id = %s
    """, [
        has_variants,
        product_id
    ])
    
    conn.commit()
    cur.close()
    conn.close()
    return success({"message": "Producto actualizado"})


def delete_product(product_id):
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        UPDATE products SET is_active = false WHERE id = %s
    """, [product_id])

    conn.commit()
    cur.close()
    conn.close()

    return success({"message": "Producto desactivado"})

print("ADMIN LAMBDA VERSION 2026-05-22-FINAL")

# =========================================================
# ORDERS
# =========================================================

def list_orders():

    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            o.id,
            o.order_number,
            c.name,
            u.email,
            o.total_amount,
            o.status,
            o.created_at
        FROM orders o
        INNER JOIN companies c
            ON o.company_id = c.id
        INNER JOIN users u
            ON o.user_id = u.id
        ORDER BY o.created_at DESC
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    return success([
        {
            "id": str(r[0]),
            "order_number": r[1],
            "company_name": r[2],
            "customer_email": r[3],
            "total_amount": float(r[4]),
            "status": r[5],
            "created_at": str(r[6])
        }
        for r in rows
    ])

def create_order_admin(admin, body):
    user_id = body.get("user_id")
    company_id = body.get("company_id")
    items = body.get("items")

    if not user_id or not company_id:
        return bad_request("user_id y company_id son requeridos")

    if not isinstance(items, list) or not items:
        return bad_request("El pedido debe contener al menos un producto")

    conn = get_connection()
    cur = conn.cursor()

    try:
        # 1. Validar cliente activo.
        cur.execute("""
            SELECT id
            FROM users
            WHERE id = %s
              AND role = 'customer'
              AND is_active = true
            FOR UPDATE
        """, [user_id])

        if not cur.fetchone():
            conn.rollback()
            return bad_request("El cliente no existe o no está activo")

        # 2. Validar empresa activa y vinculada al cliente.
        cur.execute("""
            SELECT c.id, c.order_prefix
            FROM companies c
            INNER JOIN user_companies uc
                ON uc.company_id = c.id
            WHERE c.id = %s
              AND uc.user_id = %s
              AND c.is_active = true
            FOR UPDATE OF c
        """, [company_id, user_id])

        company = cur.fetchone()

        if not company:
            conn.rollback()
            return bad_request(
                "La empresa no está activa o no está vinculada al cliente"
            )

        order_prefix = company[1]

        # 3. Crear un carrito interno para este pedido.
        cur.execute("""
            INSERT INTO carts (user_id, company_id, status)
            VALUES (%s, %s, 'OPEN')
            RETURNING id
        """, [user_id, company_id])

        cart_id = cur.fetchone()[0]

        prepared_items = []
        total_amount = Decimal("0")

        # 4. Validar productos y resolver precios desde la base.
        for item in items:
            product_id = item.get("product_id")
            quantity = item.get("quantity")
            observations = item.get("observations", "")
            variant_selection = item.get("variant_selection") or {}

            if not product_id:
                conn.rollback()
                return bad_request("Cada artículo requiere product_id")

            try:
                if isinstance(quantity, bool):
                    raise InvalidOperation
            
                quantity = Decimal(str(quantity))
            
                if (
                    not quantity.is_finite()
                    or quantity <= 0
                    or quantity != quantity.to_integral_value()
                ):
                    raise InvalidOperation
            
            except (InvalidOperation, TypeError, ValueError):
                conn.rollback()
                return bad_request(
                    "La cantidad debe ser un número entero mayor a cero"
                )

            if not isinstance(variant_selection, dict):
                conn.rollback()
                return bad_request("variant_selection debe ser un objeto")

            cur.execute("""
                SELECT id, name, code, has_variants
                FROM products
                WHERE id = %s
                  AND company_id = %s
                  AND is_active = true
            """, [product_id, company_id])

            product = cur.fetchone()

            if not product:
                conn.rollback()
                return bad_request(
                    "Uno de los productos no existe, está inactivo "
                    "o no pertenece a la empresa seleccionada"
                )

            _, product_name, product_code, has_variants = product
            variant_id = variant_selection.get("variant_id")

            if has_variants and not variant_id:
                conn.rollback()
                return bad_request(
                    f"Debe seleccionar una variante para {product_name}"
                )

            if variant_id:
                cur.execute("""
                    SELECT id, price, sku, attributes
                    FROM product_variants
                    WHERE id = %s
                      AND product_id = %s
                      AND is_active = true
                """, [variant_id, product_id])
            else:
                cur.execute("""
                    SELECT id, price, sku, attributes
                    FROM product_variants
                    WHERE product_id = %s
                      AND is_active = true
                    ORDER BY created_at ASC
                    LIMIT 1
                """, [product_id])

            variant = cur.fetchone()

            if not variant:
                conn.rollback()
                return bad_request(
                    f"El producto {product_name} no tiene una variante activa válida"
                )

            variant_id, unit_price, variant_sku, variant_attributes = variant

            if unit_price is None or unit_price < 0:
                conn.rollback()
                return bad_request(
                    f"El precio de {product_name} no es válido"
                )

            # Normalizamos el formato para mantener compatibilidad
            # con cart_items y order_items.
            variant_selection = {
                **variant_selection,
                "variant_id": str(variant_id),
                "variant_sku": variant_sku
            }

            subtotal = unit_price * quantity
            total_amount += subtotal

            prepared_items.append({
                "product_id": product_id,
                "product_name": product_name,
                "product_code": product_code,
                "unit_price": unit_price,
                "quantity": quantity,
                "subtotal": subtotal,
                "observations": observations,
                "variant_selection": variant_selection
            })

        # 5. Insertar los artículos en el carrito interno.
        for item in prepared_items:
            cur.execute("""
                INSERT INTO cart_items (
                    cart_id,
                    product_id,
                    quantity,
                    observations,
                    variant_selection,
                    unit_price
                )
                VALUES (%s, %s, %s, %s, %s::jsonb, %s)
            """, [
                cart_id,
                item["product_id"],
                item["quantity"],
                item["observations"],
                json.dumps(item["variant_selection"]),
                item["unit_price"]
            ])

        # 6. Generar el número de pedido usando el contador existente.
        cur.execute("""
            UPDATE company_order_counters
            SET last_number = last_number + 1
            WHERE company_id = %s
            RETURNING last_number
        """, [company_id])

        counter = cur.fetchone()

        if not counter:
            raise ValueError(
                "No existe un contador de pedidos para esta empresa"
            )

        order_number = f"{order_prefix}-{counter[0]:04d}"

        order_id = str(uuid.uuid4())

        # 7. Crear el pedido.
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
            user_id,
            company_id,
            cart_id,
            total_amount,
            body.get("notes"),
            body.get("customer_notes")
        ])

        # 8. Copiar los artículos al pedido.
        for item in prepared_items:
            cur.execute("""
                INSERT INTO order_items (
                    order_id,
                    product_id,
                    product_name,
                    product_code,
                    unit_price,
                    quantity,
                    subtotal,
                    observations,
                    variant_selection,
                    is_billable
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, true
                )
            """, [
                order_id,
                item["product_id"],
                item["product_name"],
                item["product_code"],
                item["unit_price"],
                item["quantity"],
                item["subtotal"],
                item["observations"],
                json.dumps(item["variant_selection"])
            ])

        # 9. Cerrar el carrito y registrar la acción administrativa.
        cur.execute("""
            UPDATE carts
            SET status = 'CLOSED',
                updated_at = now()
            WHERE id = %s
        """, [cart_id])

        cur.execute("""
            INSERT INTO order_admin_history (
                order_id,
                admin_user_id,
                action
            )
            VALUES (%s, %s, 'CREATED')
        """, [order_id, admin["id"]])

        conn.commit()

        return created({
            "id": order_id,
            "order_number": order_number,
            "user_id": str(user_id),
            "company_id": str(company_id),
            "total_amount": float(total_amount),
            "status": "PENDING",
            "created_by_admin": True
        })

    except Exception as e:
        conn.rollback()
        print("ERROR create_order_admin:", str(e))
        return server_error()

    finally:
        cur.close()
        conn.close()


def edit_order_admin(admin, order_id, body):
    items = body.get("items")

    if not isinstance(items, list) or not items:
        return bad_request(
            "El pedido debe contener al menos un producto"
        )

    conn = get_connection()
    cur = conn.cursor()

    try:
        # 1. Bloquear el pedido para evitar ediciones simultáneas.
        cur.execute("""
            SELECT id, company_id, status
            FROM orders
            WHERE id = %s
            FOR UPDATE
        """, [order_id])

        order = cur.fetchone()

        if not order:
            conn.rollback()
            return not_found("Pedido no encontrado")

        company_id = order[1]
        status = order[2]

        if status == "CANCELLED":
            conn.rollback()
            return bad_request(
                "No se puede editar un pedido cancelado"
            )

        # 2. Obtener las líneas actuales.
        cur.execute("""
            SELECT
                oi.id,
                oi.product_id,
                oi.product_name,
                oi.product_code,
                oi.quantity,
                oi.unit_price,
                oi.variant_selection,
                COALESCE(
                    oi.variant_selection->>'variant_sku',
                    pv.sku
                ) AS variant_sku
            FROM order_items oi
            LEFT JOIN product_variants pv
                ON pv.id = (oi.variant_selection->>'variant_id')::uuid
            WHERE oi.order_id = %s
            FOR UPDATE OF oi
        """, [order_id])

        
        existing_rows = cur.fetchall()

        before_data = {
            "order_id": str(order_id),
            "company_id": str(company_id),
            "status": status,
            "total_amount": None,
            "items": [
                {
                    "id": str(row[0]),
                    "product_id": str(row[1]),
                    "product_name": row[2],
                    "product_code": row[3],
                    "quantity": float(row[4]),
                    "unit_price": float(row[5]),
                    "subtotal": float(
                        Decimal(str(row[5])) * Decimal(str(row[4]))
                    ),
                    "variant_selection": (
                        json.loads(row[6])
                        if isinstance(row[6], str)
                        else row[6]
                    ) or {},
                    "variant_sku": row[7]
                }
                for row in existing_rows
            ]
        }

        cur.execute("""
            SELECT total_amount
            FROM orders
            WHERE id = %s
        """, [order_id])

        before_data["total_amount"] = float(cur.fetchone()[0])

        existing_items = {
            str(row[0]): row
            for row in existing_rows
        }


        prepared_items = []
        retained_ids = set()
        total_amount = Decimal("0")

        # 3. Validar y preparar cada línea recibida.
        for item in items:
            if not isinstance(item, dict):
                conn.rollback()
                return bad_request(
                    "Cada artículo debe ser un objeto válido"
                )

            product_id = item.get("product_id")
            item_id = item.get("id")

            try:
                quantity = Decimal(str(item.get("quantity")))

                if (
                    not quantity.is_finite()
                    or quantity <= 0
                ):
                    raise InvalidOperation()

            except (InvalidOperation, ValueError, TypeError):
                conn.rollback()
                return bad_request(
                    "Cada artículo debe tener una cantidad válida mayor que cero"
                )

            if not product_id:
                conn.rollback()
                return bad_request(
                    "Cada artículo debe incluir product_id"
                )

            original = None

            if item_id is not None:
                item_id = str(item_id)

                if item_id not in existing_items:
                    conn.rollback()
                    return bad_request(
                        "Un artículo no pertenece a este pedido"
                    )

                if item_id in retained_ids:
                    conn.rollback()
                    return bad_request(
                        "No se puede enviar dos veces el mismo artículo"
                    )

                original = existing_items[item_id]

                # Un artículo existente no puede convertirse
                # en otro producto conservando su precio histórico.
                if str(original[1]) != str(product_id):
                    conn.rollback()
                    return bad_request(
                        "Para cambiar de producto, elimine la línea "
                        "anterior y agregue una nueva"
                    )

                retained_ids.add(item_id)

            # 4. Validar que el producto pertenezca a la empresa.
            cur.execute("""
                SELECT id, name, code, has_variants
                FROM products
                WHERE id = %s
                  AND company_id = %s
                  AND is_active = true
            """, [product_id, company_id])

            product = cur.fetchone()

            if not product:
                conn.rollback()
                return bad_request(
                    "El producto no existe, está inactivo "
                    "o no pertenece a la empresa del pedido"
                )

            _, product_name, product_code, has_variants = product

            # Si no se envía una selección para una línea existente,
            # conservar la variante que ya tenía.
            if "variant_selection" in item:
                variant_selection = item["variant_selection"] or {}
            elif original:
                variant_selection = original[6] or {}
            else:
                variant_selection = {}

            if isinstance(variant_selection, str):
                try:
                    variant_selection = json.loads(variant_selection)
                except json.JSONDecodeError:
                    conn.rollback()
                    return bad_request(
                        "La selección de variante no es válida"
                    )

            if not isinstance(variant_selection, dict):
                conn.rollback()
                return bad_request(
                    "variant_selection debe ser un objeto"
                )

            variant_id = variant_selection.get("variant_id")

            # 5. Resolver y validar la variante.
            if has_variants and not variant_id:
                conn.rollback()
                return bad_request(
                    f"Debe seleccionar una variante para {product_name}"
                )

            if variant_id:
                cur.execute("""
                    SELECT id, price, sku
                    FROM product_variants
                    WHERE id = %s
                      AND product_id = %s
                      AND is_active = true
                """, [variant_id, product_id])
            else:
                cur.execute("""
                    SELECT id, price, sku
                    FROM product_variants
                    WHERE product_id = %s
                      AND is_active = true
                    ORDER BY created_at ASC
                    LIMIT 1
                """, [product_id])

            variant = cur.fetchone()

            if not variant:
                conn.rollback()
                return bad_request(
                    f"No existe una variante activa válida para {product_name}"
                )

            variant_id, current_price, variant_sku = variant

            variant_selection = {
                **variant_selection,
                "variant_id": str(variant_id),
                "variant_sku": variant_sku
            }

            # 6. Precio histórico para líneas existentes.
            # Precio actual para líneas nuevas.
            if original:
                unit_price = Decimal(str(original[5]))
            else:
                if current_price is None:
                    conn.rollback()
                    return bad_request(
                        f"La variante de {product_name} no tiene precio"
                    )

                unit_price = Decimal(str(current_price))

                if not unit_price.is_finite() or unit_price < 0:
                    conn.rollback()
                    return bad_request(
                        f"El precio de {product_name} no es válido"
                    )

            subtotal = unit_price * quantity
            total_amount += subtotal

            prepared_items.append({
                "id": item_id,
                "product_id": product_id,
                "product_name": product_name,
                "product_code": product_code,
                "quantity": quantity,
                "unit_price": unit_price,
                "subtotal": subtotal,
                "variant_selection": variant_selection,
            })

        # 7. Eliminar las líneas omitidas de la solicitud.
        for existing_id in existing_items:
            if existing_id not in retained_ids:
                cur.execute("""
                    DELETE FROM order_items
                    WHERE id = %s
                      AND order_id = %s
                """, [existing_id, order_id])

        # 8. Actualizar líneas existentes e insertar las nuevas.
        for item in prepared_items:
            if item["id"]:
                cur.execute("""
                    UPDATE order_items
                    SET
                        quantity = %s,
                        subtotal = %s,
                        variant_selection = %s
                    WHERE id = %s
                      AND order_id = %s
                """, [
                    item["quantity"],
                    item["subtotal"],
                    json.dumps(item["variant_selection"]),
                    item["id"],
                    order_id,
                ])
            else:
                cur.execute("""
                    INSERT INTO order_items (
                        order_id,
                        product_id,
                        product_name,
                        product_code,
                        unit_price,
                        quantity,
                        subtotal,
                        variant_selection,
                        is_billable
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, true
                    )
                """, [
                    order_id,
                    item["product_id"],
                    item["product_name"],
                    item["product_code"],
                    item["unit_price"],
                    item["quantity"],
                    item["subtotal"],
                    json.dumps(item["variant_selection"]),
                ])

        # 9. Actualizar el total del pedido.
        cur.execute("""
            UPDATE orders
            SET total_amount = %s
            WHERE id = %s
        """, [total_amount, order_id])

        
        # Capturar el estado posterior a la modificación.
        cur.execute("""
            SELECT
                oi.id,
                oi.product_id,
                oi.product_name,
                oi.product_code,
                oi.quantity,
                oi.unit_price,
                oi.subtotal,
                oi.variant_selection,
                COALESCE(
                    oi.variant_selection->>'variant_sku',
                    pv.sku
                ) AS variant_sku
            FROM order_items oi
            LEFT JOIN product_variants pv
                ON pv.id = (oi.variant_selection->>'variant_id')::uuid
            WHERE oi.order_id = %s
            ORDER BY oi.id
        """, [order_id])

        after_rows = cur.fetchall()

        after_data = {
            "order_id": str(order_id),
            "company_id": str(company_id),
            "status": status,
            "total_amount": float(total_amount),
            "items": [
                {
                    "id": str(row[0]),
                    "product_id": str(row[1]),
                    "product_name": row[2],
                    "product_code": row[3],
                    "quantity": float(row[4]),
                    "unit_price": float(row[5]),
                    "subtotal": float(row[6]),
                    "variant_selection": (
                        json.loads(row[7])
                        if isinstance(row[7], str)
                        else row[7]
                    ) or {},
                    "variant_sku": row[8]
                }
                for row in after_rows
            ]
        }


        # 10. Registrar la modificación administrativa.
        
        # Registrar la modificación administrativa con su historial.
        cur.execute("""
            INSERT INTO order_admin_history (
                id,
                order_id,
                admin_user_id,
                action,
                created_at,
                before_data,
                after_data
            )
            VALUES (
                %s, %s, %s, 'UPDATED', NOW(), %s::jsonb, %s::jsonb
            )
        """, [
            str(uuid.uuid4()),
            order_id,
            admin["id"],
            json.dumps(before_data, default=str),
            json.dumps(after_data, default=str)
        ])


        conn.commit()

        return success({
            "message": "Pedido actualizado correctamente",
            "id": str(order_id),
            "total_amount": float(total_amount),
            "items_count": len(prepared_items),
        })

    except Exception:
        conn.rollback()
        print("ERROR edit_order_admin:")
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()
        conn.close()


def get_order_admin(order_id):

    conn = get_connection()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                o.id,
                o.order_number,
                o.company_id,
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
                c.name,
                o.status,
                o.total_amount,
                o.notes,
                o.customer_notes,
                o.created_at
            FROM orders o
            INNER JOIN users u ON o.user_id = u.id
            INNER JOIN companies c ON o.company_id = c.id
            WHERE o.id = %s
        """, [order_id])

        order = cur.fetchone()

        if not order:
            return not_found(
                "Pedido no encontrado"
            )

        
        cur.execute("""
            SELECT
                oi.id,
                oi.product_id,
                oi.product_name,
                oi.product_code,
                oi.quantity,
                oi.unit_price,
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
            ORDER BY oi.id
        """, [order_id])


        rows = cur.fetchall()

        
        items = []

        for row in rows:
            variant_selection = row[8]

            if isinstance(variant_selection, str):
                try:
                    variant_selection = json.loads(variant_selection)
                except json.JSONDecodeError:
                    variant_selection = {}

            if variant_selection is None:
                variant_selection = {}

            items.append({
                "id": str(row[0]),
                "product_id": str(row[1]) if row[1] else None,
                "product_name": row[2],
                "product_code": row[3],
                "quantity": float(row[4]),
                "unit_price": float(row[5]),
                "subtotal": float(row[6]),
                "observations": row[7],
                "variant_selection": variant_selection,
                "variant_sku": row[9]
            })


        
        return success({
            "id": str(order[0]),
            "order_number": order[1],
            "company_id": str(order[2]) if order[2] else None,

            "customer_name": str(order[3]) if order[3] else "",
            "customer_email": str(order[4]) if order[4] else "",
            "business_name": str(order[5]) if order[5] else "",
            "cuit": str(order[6]) if order[6] else "",
            "condicion_fiscal": str(order[7]) if order[7] else "",
            "delivery_method": str(order[8]) if order[8] else "",
            "carrier_name": str(order[9]) if order[9] else "",
            "carrier_phone": str(order[10]) if order[10] else "",

            "delivery_address": str(order[11]) if order[11] else "",
            "direccion_entrega": str(order[12]) if order[12] else "",
            "direccion_transporte": str(order[13]) if order[13] else "",
            "company_name": order[14],
            "status": order[15],
            "total_amount": float(order[16]),
            "notes": order[17],
            "customer_notes": order[18],
            "created_at": str(order[19]),

            "items": items
        })

    
    except Exception as e:

        print(str(e))
        return server_error()

    finally:

        cur.close()
        conn.close()



def get_order_admin_history(order_id):

    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                id,
                admin_user_id,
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
            before_data = row[4]
            after_data = row[5]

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
                "admin_user_id": str(row[1]) if row[1] else None,
                "action": row[2],
                "created_at": str(row[3]) if row[3] else None,
                "before_data": before_data,
                "after_data": after_data
            })

        return success({
            "order_id": str(order_id),
            "history": history
        })

    except Exception:
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()
        conn.close()


def update_order_status(order_id, status=None, notes=None):
    if notes is not None:
        if not isinstance(notes, str):
            return bad_request("La descripción debe ser un texto válido")

        if len(notes) > 1000:
            return bad_request(
                "La descripción para el fabricante no puede superar los 1.000 caracteres"
            )

    conn = get_connection()
    cur = conn.cursor()

    allowed_statuses = {
        "PENDING",
        "PROCESSING",
        "COMPLETED",
        "CANCELLED",
        "CANCEL_REQUESTED",
    }

    try:
        fields = []
        values = []

        if status is not None:
            if status not in allowed_statuses:
                return bad_request("Estado de pedido no válido")

            fields.append("status = %s")
            values.append(status)

        if notes is not None:
            fields.append("notes = %s")
            values.append(notes)

        if not fields:
            return bad_request("No hay datos para actualizar")

        values.append(order_id)

        cur.execute(
            f"""
                UPDATE orders
                SET {", ".join(fields)}
                WHERE id = %s::uuid
                RETURNING id, order_number, status
            """,
            values,
        )

        order = cur.fetchone()

        if not order:
            conn.rollback()
            return not_found("Pedido no encontrado")

        conn.commit()

        return success({
            "message": "Pedido actualizado correctamente",
            "id": str(order[0]),
            "order_number": order[1],
            "status": order[2],
        })

    except Exception:
        conn.rollback()
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()
        conn.close()




def send_order_pdf(user, order_id):
    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                o.id,
                o.order_number,
                o.company_id,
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
                u.ciudad,
                u.provincia,
                c.name,
                o.status,
                o.total_amount,
                o.notes,
                o.customer_notes,
                o.created_at,
                c.contact_email
            FROM orders o
            INNER JOIN users u ON o.user_id = u.id
            INNER JOIN companies c ON o.company_id = c.id
            WHERE o.id = %s
        """, [order_id])

        order = cur.fetchone()

        if not order:
            return not_found("Pedido no encontrado")

        contact_email = order[22]

        if not contact_email:
            return bad_request("La empresa no tiene email configurado")

        cur.execute("""
            SELECT
                oi.product_name,
                oi.product_code,
                oi.quantity,
                oi.unit_price,
                oi.subtotal,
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

        rows = cur.fetchall()

        # -----------------------------------------------------
        # DATOS Y FORMATO
        # -----------------------------------------------------

        def money(value):
            return f"${float(value or 0):.2f}"

        def quantity(value):
            number = float(value or 0)
            return str(int(number)) if number.is_integer() else str(number)

        def safe_text(value):
            return escape(str(value)) if value is not None else "-"

        def format_date(value):
            if not value:
                return "-"
            if hasattr(value, "strftime"):
                return value.strftime("%d/%m/%Y")
            return str(value)

        styles = getSampleStyleSheet()

        title_style = ParagraphStyle(
            "OrderTitle",
            parent=styles["Heading1"],
            fontName="Helvetica",
            fontSize=18,
            leading=21,
            textColor=colors.black,
            spaceAfter=3 * mm,
        )

        normal_style = ParagraphStyle(
            "OrderNormal",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=9,
            leading=11,
            textColor=colors.HexColor("#333333"),
        )

        small_style = ParagraphStyle(
            "OrderSmall",
            parent=normal_style,
            fontSize=9,
            leading=11,
        )

        section_style = ParagraphStyle(
            "OrderSection",
            parent=normal_style,
            fontName="Helvetica",
            fontSize=11,
            leading=13,
            textColor=colors.HexColor("#6b1426"),
            spaceAfter=2 * mm,
        )

        customer_style = ParagraphStyle(
            "CustomerSection",
            parent=section_style,
        )

        total_style = ParagraphStyle(
            "OrderTotal",
            parent=normal_style,
            fontName="Helvetica",
            fontSize=12,
            leading=15,
            textColor=colors.HexColor("#6b1426"),
        )

        # -----------------------------------------------------
        # DOCUMENTO PDF
        # -----------------------------------------------------

        pdf_buffer = BytesIO()

        def draw_page(canvas, document):
            page_width, page_height = A4

            # Encabezado solamente en la primera página,
            # igual que el PDF descargable del frontend.
            if document.page == 1:
                logo_path = os.path.join(
                    os.path.dirname(__file__),
                    "assets",
                    "logo-share.png"
                )

                if os.path.exists(logo_path):
                    try:
                        canvas.drawImage(
                            logo_path,
                            14 * mm,
                            page_height - 26 * mm,
                            width=45 * mm,
                            height=18 * mm,
                            preserveAspectRatio=True,
                            anchor="c",
                            mask="auto"
                        )
                    except Exception as logo_error:
                        print(f"Error cargando logo: {logo_error}")

                canvas.setFont("Helvetica-Bold", 9)
                canvas.setFillColor(colors.HexColor("#6b1426"))
                canvas.drawString(
                    14 * mm,
                    page_height - 32 * mm,
                    "SNB REPRESENTACIONES"
                )

                canvas.setFont("Helvetica", 8)
                canvas.setFillColor(colors.HexColor("#666666"))
                canvas.drawString(
                    14 * mm,
                    page_height - 37 * mm,
                    "Sistema B2B - Gestión de pedidos"
                )

                canvas.setStrokeColor(colors.HexColor("#6b1426"))
                canvas.setLineWidth(0.7)
                canvas.line(
                    14 * mm,
                    page_height - 40 * mm,
                    page_width - 14 * mm,
                    page_height - 40 * mm
                )

            # Pie en todas las páginas.
            canvas.setStrokeColor(colors.HexColor("#dddddd"))
            canvas.setLineWidth(0.5)
            canvas.line(
                14 * mm,
                15 * mm,
                page_width - 14 * mm,
                15 * mm
            )

            canvas.setFont("Helvetica", 7)
            canvas.setFillColor(colors.HexColor("#777777"))
            canvas.drawString(
                14 * mm,
                10 * mm,
                "SNB Representaciones - Sistema B2B"
            )
            canvas.drawRightString(
                page_width - 14 * mm,
                10 * mm,
                f"Generado el {datetime.date.today().strftime('%d/%m/%Y')}"
            )

        doc = SimpleDocTemplate(
            pdf_buffer,
            pagesize=A4,
            rightMargin=14 * mm,
            leftMargin=14 * mm,
            topMargin=45 * mm,
            bottomMargin=22 * mm,
            title=f"Orden de pedido {order[1] or str(order[0])[:8]}"
        )

        story = []

        order_number = order[1] or str(order[0])[:8].upper()

        story.append(Paragraph("ORDEN DE PEDIDO", title_style))
        story.append(Paragraph(
            f"<b>Pedido N°:</b> {safe_text(order_number)}",
            normal_style
        ))
        story.append(Paragraph(
            f"<b>Fecha:</b> {format_date(order[21])}",
            normal_style
        ))
        story.append(Spacer(1, 5 * mm))

        # -----------------------------------------------------
        # CLIENTE Y EMPRESA PROVEEDORA
        # -----------------------------------------------------

        customer_lines = [
            Paragraph("CLIENTE", section_style),
            Paragraph(
                f"<b>Razón social:</b> {safe_text(order[5] or order[16])}",
                normal_style
            ),
        ]

        if order[6]:
            customer_lines.append(Paragraph(
                f"<b>CUIT:</b> {safe_text(order[6])}",
                normal_style
            ))

        if order[7]:
            customer_lines.append(Paragraph(
                f"<b>Condición fiscal:</b> {safe_text(order[7])}",
                normal_style
            ))

        if order[8]:
            customer_lines.append(Paragraph(
                f"<b>Tipo de transporte:</b> {safe_text(order[8])}",
                normal_style
            ))

        if order[9]:
            customer_lines.append(Paragraph(
                f"<b>Transporte:</b> {safe_text(order[9])}",
                normal_style
            ))

        if order[10]:
            customer_lines.append(Paragraph(
                f"<b>Tel. transporte:</b> {safe_text(order[10])}",
                normal_style
            ))

        delivery_address = order[11] or order[12]

        if delivery_address:
            customer_lines.append(Paragraph(
                f"<b>Dirección de entrega:</b> {safe_text(delivery_address)}",
                normal_style
            ))

        if order[13]:
            customer_lines.append(Paragraph(
                f"<b>Dirección del transporte:</b> {safe_text(order[13])}",
                normal_style
            ))

        location = ", ".join(
            str(value) for value in (order[14], order[15]) if value
        )

        if location:
            customer_lines.append(Paragraph(
                f"<b>Ubicación:</b> {safe_text(location)}",
                normal_style
            ))

        customer_lines.append(Paragraph(
            f"<b>Cliente:</b> {safe_text(order[3])}",
            normal_style
        ))

        supplier_lines = [
            Paragraph("EMPRESA PROVEEDORA", section_style),
            Paragraph(
                f"<b>Empresa:</b> {safe_text(order[16])}",
                normal_style
            ),
        ]

        info_table = Table(
            [[customer_lines, supplier_lines]],
            colWidths=[91 * mm, 91 * mm],
            hAlign="LEFT"
        )

        info_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5 * mm),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ]))

        story.append(info_table)
        story.append(Spacer(1, 7 * mm))

        # -----------------------------------------------------
        # PRODUCTOS
        # -----------------------------------------------------

        sorted_rows = sorted(
            rows,
            key=lambda row: str(row[0] or "").casefold()
        )

        table_data = [[
            "Producto",
            "Código",
            "SKU",
            "Cant.",
            "P. Unit.",
            "Subtotal"
        ]]

        for row in sorted_rows:
            product_name = safe_text(row[0])

            variant_selection = row[5] or {}

            if isinstance(variant_selection, str):
                try:
                    variant_selection = json.loads(variant_selection)
                except (ValueError, TypeError):
                    variant_selection = {}

            if not isinstance(variant_selection, dict):
                variant_selection = {}

            variant_parts = []

            for key, value in variant_selection.items():
                if key == "variant_id" or value in (None, ""):
                    continue

                variant_parts.append(safe_text(value))

            if variant_parts:
                product_name += (
                    "<br/><font size='7' color='#666666'>"
                    + " · ".join(variant_parts)
                    + "</font>"
                )

            table_data.append([
                Paragraph(product_name, normal_style),
                Paragraph(safe_text(row[1]), normal_style),
                Paragraph(safe_text(row[6]), normal_style),
                quantity(row[2]),
                money(row[3]),
                money(row[4]),
            ])

        products_table = Table(
            table_data,
            colWidths=[
                60 * mm,
                25 * mm,
                25 * mm,
                15 * mm,
                25 * mm,
                25 * mm,
            ],
            repeatRows=1,
            hAlign="LEFT"
        )

        products_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#6b1426")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 9),
            ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
            ("FONTSIZE", (0, 1), (-1, -1), 9),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [
                colors.white,
                colors.HexColor("#f5f5f5")
            ]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (1, 1), (2, -1), "LEFT"),
            ("ALIGN", (3, 1), (3, -1), "CENTER"),
            ("ALIGN", (4, 1), (5, -1), "RIGHT"),
            ("ALIGN", (3, 0), (3, 0), "CENTER"),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))

        story.append(products_table)
        story.append(Spacer(1, 5 * mm))

        # -----------------------------------------------------
        # TOTAL
        # -----------------------------------------------------

        story.append(Spacer(1, 5 * mm))
        story.append(Paragraph(
            f"<b>TOTAL: {money(order[18])}</b>",
            total_style
        ))

        # -----------------------------------------------------
        # OBSERVACIONES
        # -----------------------------------------------------

        if order[20]:
            story.append(Spacer(1, 6 * mm))
            story.append(Paragraph(
                "OBSERVACIONES DEL CLIENTE:",
                ParagraphStyle(
                    "CustomerNotes",
                    parent=section_style,
                    textColor=colors.HexColor("#666666")
                )
            ))
            story.append(Paragraph(
                safe_text(order[20]).replace("\n", "<br/>"),
                normal_style
            ))

        if order[19]:
            story.append(Spacer(1, 5 * mm))
            story.append(Paragraph(
                "DESCRIPCIÓN PARA EL FABRICANTE:",
                section_style
            ))
            story.append(Paragraph(
                safe_text(order[19]).replace("\n", "<br/>"),
                normal_style
            ))

        doc.build(
            story,
            onFirstPage=draw_page,
            onLaterPages=draw_page
        )

        pdf_bytes = pdf_buffer.getvalue()
        pdf_buffer.close()

        # -----------------------------------------------------
        # EMAIL CON PDF ADJUNTO
        # -----------------------------------------------------

        order_id_text = str(order[0])
        filename = f"pedido-{order_id_text[:8]}.pdf"

        msg = MIMEMultipart()
        msg["Subject"] = f"Nuevo pedido {order_number} - {BUSINESS_NAME}"
        msg["From"] = ORDER_EMAIL_FROM
        msg["To"] = contact_email
        
        if REPLY_TO_EMAIL:
            msg["Reply-To"] = REPLY_TO_EMAIL

        html_body = f"""
        <html>
        <body style="font-family:Arial,sans-serif;color:#333;">
            <h2 style="color:#6b1426;">{safe_text(BUSINESS_NAME)} - Nuevo pedido</h2>
            <p>Se ha generado un nuevo pedido.</p>
            <p><strong>Pedido N°:</strong> {safe_text(order_number)}</p>
            <p><strong>Cliente:</strong> {safe_text(order[3])}</p>
            <p><strong>Empresa:</strong> {safe_text(order[16])}</p>
            <p><strong>Total:</strong> {money(order[18])}</p>
            <p>Se adjunta el PDF con el detalle completo del pedido.</p>
            <p>
                <strong>Confirmación de recepción:</strong>
                Por favor, respondé a este correo para confirmar que recibiste
                correctamente el pedido.
            </p>
            <p>
                Tu respuesta llegará al responsable comercial de
                SNB Representaciones.
            </p>
        </body>
        </html>
        """

        msg.attach(MIMEText(html_body, "html", "utf-8"))

        attachment = MIMEApplication(pdf_bytes, _subtype="pdf")
        attachment.add_header(
            "Content-Disposition",
            "attachment",
            filename=filename
        )
        msg.attach(attachment)

        ses_response = ses.send_raw_email(
            Source=ORDER_EMAIL_FROM,
            Destinations=[contact_email],
            RawMessage={"Data": msg.as_string()},
            ConfigurationSetName="snb-order-email-tracking",
            Tags=[
                {
                    "Name": "order_id",
                    "Value": order_id_text
                }
            ]
        )

        return success({
            "message": "Email enviado correctamente con el PDF adjunto",
            "message_id": ses_response["MessageId"]
        })

    except Exception as e:
        print(f"Error enviando pedido por email: {str(e)}")
        traceback.print_exc()
        return server_error()

    finally:
        cur.close()
        conn.close()


# =========================================================
# ACCOUNTS REQUESTS
# =========================================================

def generate_temporary_password():
    password = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
        secrets.choice("!@#$%^&*")
    ]

    password += [
        secrets.choice(
            string.ascii_letters + string.digits + "!@#$%^&*"
        )
        for _ in range(8)
    ]

    secrets.SystemRandom().shuffle(password)

    return ''.join(password)
    

def list_account_requests():

    conn = None
    cur = None

    try:
        conn = get_connection()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                id,
                full_name,
                email,
                phone,
                business_name,
                delivery_method,
                carrier_name,
                carrier_phone,
                delivery_address,
                status,
                created_at,
                mail_adicional,
                telefono_oficina,
                telefono_adicional,
                cuit,
                condicion_fiscal,
                direccion,
                ciudad,
                provincia,
                direccion_transporte
            FROM account_requests
            WHERE status IN ('pending', 'approved')
            ORDER BY created_at DESC
        """)

        rows = cur.fetchall()

        requests = []

        for row in rows:
            requests.append({
                "id": str(row[0]),
                "full_name": row[1],
                "email": row[2],
                "phone": row[3],
                "business_name": row[4],
                "delivery_method": row[5],
                "carrier_name": row[6],
                "carrier_phone": row[7],
                "delivery_address": row[8],
                "status": row[9],
                "created_at": row[10].isoformat() if row[10] else None,
                "mail_adicional": row[11],
                "telefono_oficina": row[12],
                "telefono_adicional": row[13],
                "cuit": row[14],
                "condicion_fiscal": row[15],
                "direccion": row[16],
                "ciudad": row[17],
                "provincia": row[18],
                "direccion_transporte": row[19]
            })

        return success(requests)

    except Exception as e:
        print("LIST ACCOUNT REQUESTS ERROR")
        print(str(e))
        return server_error()

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



def approve_account_request(request_id, body):
    conn = None
    cur = None
    cognito_sub = None
    cognito_user_created = False

    try:
        companies = body.get("companies", [])
        role = body.get("role", "customer")

        # 1. Conectar a PostgreSQL
        conn = get_connection()
        cur = conn.cursor()

        # 2. Buscar solicitud
        cur.execute("""
            SELECT full_name, email, phone, business_name,
                   delivery_method, carrier_name, carrier_phone, delivery_address,
                   mail_adicional, telefono_oficina, telefono_adicional,
                   cuit, condicion_fiscal, direccion, ciudad, provincia,
                   direccion_transporte, status
            FROM account_requests
            WHERE id = %s
        """, [request_id])

        row = cur.fetchone()

        if not row:
            return not_found("Solicitud no encontrada")

        (
            full_name, email, phone, business_name,
            delivery_method, carrier_name, carrier_phone, delivery_address,
            mail_adicional, telefono_oficina, telefono_adicional,
            cuit, condicion_fiscal, direccion, ciudad, provincia,
            direccion_transporte, status
        ) = row

        # 3. Validar estado
        if status != "pending":
            return bad_request(
                "La solicitud no está pendiente de aprobación"
            )

        email = email.strip().lower()

        # 4. Aplicar datos editados por el administrador
        full_name = body.get("full_name", full_name)
        phone = body.get("phone", phone)
        business_name = body.get("business_name", business_name)
        cuit = body.get("cuit", cuit)
        condicion_fiscal = body.get("condicion_fiscal", condicion_fiscal)
        direccion = body.get("direccion", direccion)
        ciudad = body.get("ciudad", ciudad)
        provincia = body.get("provincia", provincia)
        delivery_method = body.get("delivery_method", delivery_method)
        delivery_address = body.get("delivery_address", delivery_address)
        carrier_name = body.get("carrier_name", carrier_name)
        carrier_phone = body.get("carrier_phone", carrier_phone)
        direccion_transporte = body.get(
            "direccion_transporte", direccion_transporte
        )
        mail_adicional = body.get("mail_adicional", mail_adicional)
        telefono_oficina = body.get(
            "telefono_oficina", telefono_oficina
        )
        telefono_adicional = body.get(
            "telefono_adicional", telefono_adicional
        )

        # 5. Generar contraseña temporal
        temp_password = generate_temporary_password()

        # 6. Crear usuario en Cognito
        try:
            response = cognito.admin_create_user(
                UserPoolId=USER_POOL_ID,
                Username=email,
                TemporaryPassword=temp_password,
                UserAttributes=[
                    {"Name": "email", "Value": email},
                    {"Name": "name", "Value": full_name},
                    {"Name": "custom:role", "Value": role},
                    {"Name": "email_verified", "Value": "true"}
                ],
                MessageAction="SUPPRESS"
            )

            cognito_sub = response["User"]["Username"]
            cognito_user_created = True

        except cognito.exceptions.UsernameExistsException:
            return bad_request(
                "Ya existe un usuario con ese email"
            )

        # 7. Insertar usuario en PostgreSQL
        cur.execute("""
            INSERT INTO users (
                id, email, full_name, phone,
                business_name, cuit, condicion_fiscal,
                direccion, direccion_entrega, direccion_transporte,
                ciudad, provincia,
                telefono_oficina, telefono_adicional,
                mail_adicional,
                delivery_method, carrier_name, carrier_phone, delivery_address,
                role, is_active,
                cognito_sub
            )
            VALUES (
                %s,%s,%s,%s,
                %s,%s,%s,
                %s,%s,%s,
                %s,%s,
                %s,%s,
                %s,
                %s,%s,%s,%s,
                %s,%s,
                %s
            )
        """, [
            cognito_sub,
            email,
            full_name,
            phone,
            business_name,
            cuit,
            condicion_fiscal,
            direccion,
            delivery_address,
            direccion_transporte,
            ciudad,
            provincia,
            telefono_oficina,
            telefono_adicional,
            mail_adicional,
            delivery_method,
            carrier_name,
            carrier_phone,
            delivery_address,
            role,
            True,
            cognito_sub
        ])

        # 8. Vincular empresas elegidas por el administrador
        for company_id in companies:
            cur.execute("""
                INSERT INTO user_companies (user_id, company_id)
                VALUES (%s, %s)
                ON CONFLICT DO NOTHING
            """, [cognito_sub, company_id])

        # 9. Marcar solicitud como aprobada
        cur.execute("""
            UPDATE account_requests
            SET status = 'approved'
            WHERE id = %s
              AND status = 'pending'
        """, [request_id])

        if cur.rowcount != 1:
            raise Exception(
                "No se pudo actualizar el estado de la solicitud"
            )

        # 10. Confirmar transacción
        conn.commit()

        # 11. Devolver credenciales temporales
        return success({
            "id": cognito_sub,
            "email": email,
            "full_name": full_name,
            "temporary_password": temp_password,
            "message": (
                "Usuario creado y solicitud aprobada. "
                "Comunicá la contraseña temporal al cliente."
            )
        })

    except Exception as e:
        if conn:
            conn.rollback()

        # Eliminar usuario de Cognito si falló la persistencia
        if cognito_user_created:
            try:
                cognito.admin_delete_user(
                    UserPoolId=USER_POOL_ID,
                    Username=cognito_sub
                )
            except Exception as rollback_error:
                print(
                    "ERROR ELIMINANDO USUARIO DE COGNITO "
                    "DURANTE ROLLBACK:"
                )
                print(str(rollback_error))

        print("APPROVE ACCOUNT REQUEST ERROR")
        print(str(e))

        return server_error()

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



def resend_account_access(request_id):
    conn = None
    cur = None

    try:
        conn = get_connection()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                u.email,
                u.full_name,
                u.cognito_sub
            FROM account_requests ar
            JOIN users u
              ON LOWER(TRIM(u.email)) = LOWER(TRIM(ar.email))
            WHERE ar.id = %s
              AND ar.status = 'approved'
        """, [request_id])

        row = cur.fetchone()

        if not row:
            return not_found(
                "Solicitud aprobada o usuario no encontrado"
            )

        email, full_name, cognito_sub = row
        email = email.strip().lower()

        # Consultar el estado real del usuario en Cognito
        cognito_user = cognito.admin_get_user(
            UserPoolId=USER_POOL_ID,
            Username=cognito_sub
        )

        user_status = cognito_user.get("UserStatus")

        # Solo permitir regenerar si todavía debe cambiar
        # su contraseña temporal.
        if user_status != "FORCE_CHANGE_PASSWORD":
            print(
                f"REGENERATE PASSWORD BLOCKED - "
                f"UserStatus: {user_status}"
            )

            return bad_request(
                "El usuario ya no tiene una contraseña temporal pendiente. "
                "No se puede regenerar el acceso."
            )

        temp_password = generate_temporary_password()

        cognito.admin_set_user_password(
            UserPoolId=USER_POOL_ID,
            Username=cognito_sub,
            Password=temp_password,
            Permanent=False
        )

        return success({
            "message": (
                "Contraseña temporal regenerada. "
                "Comunicá la nueva contraseña al cliente."
            ),
            "email": email,
            "full_name": full_name,
            "temporary_password": temp_password
        })

    except Exception as e:
        print("REGENERATE ACCOUNT PASSWORD ERROR")
        print(str(e))
        return server_error()

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

def reject_account_request(request_id):
    conn = None
    cur = None

    try:
        conn = get_connection()
        cur = conn.cursor()

        cur.execute("""
            UPDATE account_requests
            SET status = 'rejected'
            WHERE id = %s::uuid
              AND status = 'pending'
        """, [request_id])

        if cur.rowcount != 1:
            conn.rollback()

            return bad_request(
                "La solicitud no existe o ya no está pendiente de aprobación"
            )

        conn.commit()

        return success({
            "message": "Solicitud rechazada con éxito",
            "id": request_id
        })

    except Exception as e:
        if conn:
            conn.rollback()

        print("ERROR AL RECHAZAR SOLICITUD EN BD:", str(e))
        return server_error()

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

def forgot_password(body):
    email = body.get("email")
    if not email:
        return bad_request("Email requerido")

    # 1. Verificar que el usuario existe en Cognito
    try:
        cognito.admin_get_user(
            UserPoolId=USER_POOL_ID,
            Username=email
        )
    except cognito.exceptions.UserNotFoundException:
        return bad_request("No existe un usuario con ese email")
    except Exception as e:
        return server_error(f"Error verificando usuario: {str(e)}")

    # 2. Generar código de 6 dígitos
    reset_code = ''.join(secrets.choice(string.digits) for _ in range(6))
    
    # 3. Guardar en DB con vencimiento de 15 minutos
    conn = get_connection()
    cur = conn.cursor()
    
    try:
        # Invalidar códigos anteriores no usados
        cur.execute("""
            UPDATE password_resets 
            SET used = TRUE 
            WHERE email = %s AND used = FALSE
        """, [email])
        
        # Insertar nuevo código
        cur.execute("""
            INSERT INTO password_resets (email, code, expires_at)
            VALUES (%s, %s, NOW() + INTERVAL '15 minutes')
        """, [email, reset_code])
        
        conn.commit()
    except Exception as e:
        conn.rollback()
        return server_error(f"Error guardando código: {str(e)}")
    finally:
        cur.close()
        conn.close()

    # 4. Enviar email con el código vía SES
    try:
        login_url = FORGOT_PASSWORD_URL
        
        ses.send_email(
            Source=EMAIL_FROM,
            Destination={"ToAddresses": [email]},
            Message={
                "Subject": {"Data": f"Recuperación de contraseña - {BUSINESS_NAME}"},
                "Body": {
                    "Html": {
                        "Data": f"""<html>
<body style="font-family:Arial,sans-serif;color:#333;max-width:600px;margin:0 auto;">
    <div style="text-align:center;padding:20px 0;">
        <img src={LOGO_URL} alt={LOGO_INITIALS} style="max-width:200px;">
    </div>
    <h2 style="color:#6b1426;">Recuperación de contraseña</h2>
    <p>Recibimos una solicitud para restablecer tu contraseña.</p>
    <div style="background:#f5f5f5;padding:15px;border-radius:8px;margin:20px 0;text-align:center;">
        <p style="margin:5px 0;font-size:14px;color:#666;">Tu código de verificación es:</p>
        <p style="margin:10px 0;font-size:32px;font-weight:bold;color:#6b1426;letter-spacing:4px;">{reset_code}</p>
    </div>
    <p style="text-align:center;">Este código expira en <strong>15 minutos</strong>.</p>
    <p style="text-align:center;">Si no solicitaste este cambio, ignorá este email.</p>
    <hr style="border:none;border-top:1px solid #ddd;margin:30px 0;">
    <p style="font-size:12px;color:#666;text-align:center;">
        {BUSINESS_NAME} - Sistema B2B<br>
        Este es un email automático, no respondas a esta dirección.
    </p>
</body>
</html>"""
                    }
                }
            }
        )
    except Exception as e:
        print(f"Error enviando email de recuperación: {e}")
        # No revelamos al usuario si el email falló, por seguridad

    return success({
        "message": "Si el email existe, recibirás un código de recuperación"
    })

def confirm_forgot_password(body):
    email = body.get("email")
    code = body.get("code")
    new_password = body.get("new_password")

    if not email or not code or not new_password:
        return bad_request("Email, código y nueva contraseña son requeridos")

    # Validar fuerza de contraseña (mínimo 8 caracteres)
    if len(new_password) < 8:
        return bad_request("La contraseña debe tener al menos 8 caracteres")

    # 1. Buscar código válido en DB
    conn = get_connection()
    cur = conn.cursor()
    
    try:
        cur.execute("""
            SELECT code, expires_at, used 
            FROM password_resets 
            WHERE email = %s 
            ORDER BY created_at DESC 
            LIMIT 1
        """, [email])
        
        row = cur.fetchone()
        
        if not row:
            return bad_request("Código inválido o expirado")
        
        db_code, expires_at, used = row
        
        if used:
            return bad_request("Este código ya fue utilizado")
        
        if expires_at < datetime.now():
            return bad_request("El código expiró. Solicitá uno nuevo")

        if db_code != code:
            return bad_request("Código incorrecto")

        # 2. Cambiar contraseña en Cognito
        cognito.admin_set_user_password(
            UserPoolId=USER_POOL_ID,
            Username=email,
            Password=new_password,
            Permanent=True
        )

        # 3. Marcar código como usado
        cur.execute("""
            UPDATE password_resets 
            SET used = TRUE 
            WHERE email = %s AND code = %s
        """, [email, code])
        
        conn.commit()

    except cognito.exceptions.InvalidPasswordException as e:
        return bad_request("La contraseña no cumple los requisitos de seguridad")
    except Exception as e:
        conn.rollback()
        return server_error(f"Error actualizando contraseña: {str(e)}")
    finally:
        cur.close()
        conn.close()

    return success({
        "message": "Contraseña actualizada correctamente"
    })


def process_ses_sns_event(event):
    """
    Procesa notificaciones SES recibidas mediante SNS.
    Registra un evento por destinatario y evita duplicados.
    """

    records = event.get("Records", [])

    conn = None
    cur = None

    try:
        conn = get_connection()
        cur = conn.cursor()

        for record in records:
            if record.get("EventSource") != "aws:sns":
                continue

            message_raw = record.get("Sns", {}).get("Message")

            if not message_raw:
                raise ValueError("SNS record sin Message")

            ses_event = json.loads(message_raw)

            event_type = (
                ses_event.get("eventType")
                or ses_event.get("notificationType")
            )

            if not event_type:
                raise ValueError("Evento SES sin eventType")

            event_type = event_type.upper()

            supported_events = {
                "SEND",
                "DELIVERY",
                "BOUNCE",
                "COMPLAINT",
                "REJECT",
            }

            if event_type not in supported_events:
                print(f"Evento SES ignorado: {event_type}")
                continue

            mail = ses_event.get("mail", {})
            ses_message_id = mail.get("messageId")

            if not ses_message_id:
                raise ValueError("Evento SES sin messageId")

            tags = mail.get("tags", {})
            order_id_values = tags.get("order_id", [])

            if isinstance(order_id_values, list):
                order_id = order_id_values[0] if order_id_values else None
            else:
                order_id = order_id_values

            if not order_id:
                print(
                    f"Evento SES {ses_message_id} sin tag order_id. "
                    "No se registra."
                )
                continue

            event_data = ses_event.get(event_type.lower(), {})

            event_at = (
                event_data.get("timestamp")
                or mail.get("timestamp")
            )

            if not event_at:
                raise ValueError(
                    f"Evento SES {event_type} sin timestamp"
                )

            recipients = []

            if event_type == "DELIVERY":
                recipients = event_data.get("recipients", [])

            elif event_type == "BOUNCE":
                recipients = [
                    item.get("emailAddress")
                    for item in event_data.get("bouncedRecipients", [])
                ]

            elif event_type == "COMPLAINT":
                recipients = [
                    item.get("emailAddress")
                    for item in event_data.get("complainedRecipients", [])
                ]

            if not recipients:
                recipients = mail.get("destination", [])

            recipients = [
                email.strip()
                for email in recipients
                if isinstance(email, str) and email.strip()
            ]

            if not recipients:
                raise ValueError(
                    f"Evento SES {event_type} sin destinatarios"
                )

            details_json = json.dumps(ses_event, default=str)

            for recipient_email in recipients:
                cur.execute(
                    """
                    INSERT INTO order_email_events (
                        order_id,
                        ses_message_id,
                        event_type,
                        recipient_email,
                        event_at,
                        details
                    )
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb)
                    ON CONFLICT (
                        ses_message_id,
                        event_type,
                        event_at,
                        recipient_email
                    )
                    DO NOTHING
                    """,
                    (
                        order_id,
                        ses_message_id,
                        event_type,
                        recipient_email,
                        event_at,
                        details_json,
                    )
                )

        conn.commit()
        print("Eventos SES procesados correctamente.")

    except Exception:
        if conn:
            conn.rollback()

        print("Error procesando evento SNS/SES:")
        print(traceback.format_exc())
        raise

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


def get_order_email_events(order_id):
    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute(
            """
            SELECT
                id,
                ses_message_id,
                event_type,
                recipient_email,
                event_at,
                details
            FROM order_email_events
            WHERE order_id = %s
            ORDER BY event_at ASC, id ASC
            """,
            [order_id]
        )

        rows = cur.fetchall()

        events = []

        for row in rows:
            details = row[5]

            if isinstance(details, str):
                try:
                    details = json.loads(details)
                except json.JSONDecodeError:
                    details = {}

            events.append({
                "id": row[0],
                "ses_message_id": row[1],
                "event_type": row[2],
                "recipient_email": row[3],
                "event_at": row[4],
                "details": details or {},
            })

        return success({
            "order_id": str(order_id),
            "events": events,
        })

    except Exception:
        print(traceback.format_exc())
        return server_error()

    finally:
        cur.close()
        conn.close()

# =========================================================
# HANDLER PRINCIPAL
# =========================================================

def handler(event, context):

    # SNS -> SES tracking
    if isinstance(event, dict) and any(
        record.get("EventSource") == "aws:sns"
        for record in event.get("Records", [])
    ):
        process_ses_sns_event(event)

        return {
            "statusCode": 200,
            "body": "SNS event processed"
        }

    # API Gateway -> rutas HTTP existentes
    print(f"DEBUG: Evento completo recibido: {json.dumps(event)}")

    method = event["requestContext"]["http"]["method"]
    path = event["requestContext"]["http"]["path"]

    print("METHOD:", method)
    print("PATH:", path)

    user, error = require_admin(event)

    if error:
        return error

    try:

        body = json.loads(event.get("body") or "{}")
        print(f"DEBUG: El cuerpo (body) que la Lambda procesará es: {body}")
        params = event.get("queryStringParameters") or {}
        path_params = event.get("pathParameters") or {}

        resource_id = path_params.get("id")

        # ==========================
        # USERS
        # ==========================

        if path.startswith("/admin/users"):

            if method == "GET" and not resource_id:
                return list_users()

            if method == "POST":
                return create_user(body)

            if method == "PATCH" and resource_id:
                return update_user(resource_id, body)
            

        # ==========================
        # ACCOUNT REQUESTS
        # ==========================
        
        if (
            path == "/admin/account-requests"
            or path.startswith("/admin/account-requests/")
        ):

            # 1. Listar todas las solicitudes (GET /admin/account-requests)
            if method == "GET" and path == "/admin/account-requests":
                return list_account_requests()
            
            # 2. Rechazar una solicitud específica (POST /admin/account-requests/{id}/reject)
            if method == "POST" and path.endswith("/reject"):
                req_id = resource_id or path.split("/")[-2]
                return reject_account_request(req_id)
            
            if method == "POST" and path.endswith("/accept"):
                req_id = resource_id or path.split("/")[-2]
                return approve_account_request(req_id, body)

            if method == "POST" and path.endswith("/resend-access"):
                req_id = resource_id or path.split("/")[-2]
                return resend_account_access(req_id)
    

        # ==========================
        # COMPANIES
        # ==========================
        
        if path.startswith("/admin/companies"):
        
            if method == "GET":
        
                if resource_id:
                    return get_company(resource_id)
        
                return list_companies()
        
            if method == "POST":
                return create_company(body)
        
            if method == "PATCH" and resource_id:
                return update_company(resource_id, body)

            if method == "DELETE" and resource_id:
                return delete_company(resource_id)

        # ==========================
        # PRODUCTS
        # ==========================

        if path.startswith("/admin/products"):

            if method == "GET":
                if resource_id:
                    return get_product(resource_id)
                return list_products(params)

            if method == "POST":
                return create_product(body)

            if method == "PATCH" and resource_id:
                return update_product(resource_id, body)

            if method == "DELETE" and resource_id:
                return delete_product(resource_id)

        # ==========================
        # ORDERS
        # ==========================

        if path.startswith("/admin/orders"):

            if method == "POST" and not resource_id and path.rstrip("/") == "/admin/orders":
                return create_order_admin(user, body)

            if method == "GET" and not resource_id:
                return list_orders()

            if method == "GET" and resource_id and path.endswith("/history"):
                return get_order_admin_history(resource_id)

            if (
                method == "GET"
                and resource_id
                and path.endswith("/email-events")
            ):
                return get_order_email_events(resource_id)
            
            if method == "GET" and resource_id:
                return get_order_admin(resource_id)

            if method == "PATCH" and resource_id and path.endswith("/edit"):
                return edit_order_admin(user, resource_id, body)

            if method == "PATCH" and resource_id:
                return update_order_status(
                    resource_id,
                    body.get("status"),
                    body.get("notes")
                )

            if method == "POST" and resource_id and path.endswith("/send-pdf"):
                return send_order_pdf(user, resource_id)

    except Exception as e:
        print(str(e))
        return server_error()