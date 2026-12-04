import { useEffect, useState, useRef } from "react";
import { ClipboardList, History, CheckCircle2 } from "lucide-react";
import {
  getAdminOrders,
  getAdminOrder,
  getAdminOrderHistory,
  getAdminOrderEmailEvents,
  updateAdminOrderStatus,
  updateAdminOrder,
  sendOrderPDFByEmail,
  editAdminOrder,
  createAdminOrder,
} from "../../services/adminOrdersService";
import { getUsers } from "../../services/adminUserService";
import "./Orders.css";
import { getProducts, getProduct } from "../../services/adminProductService";

const NOTES_MAX_LENGTH = 1000;

function HistorySnapshot({ title, snapshot }) {
  if (!snapshot) {
    return (
      <div>
        <strong>{title}</strong>
        <p style={{ color: "#6b7280", fontSize: "13px" }}>
          No hay una copia de este estado registrada.
        </p>
      </div>
    );
  }

  const items = Array.isArray(snapshot.items) ? snapshot.items : [];

  return (
    <div style={{
      flex: "1 1 280px",
      minWidth: 0,
      padding: "14px",
      background: "#fff",
      border: "1px solid #e5e7eb",
      borderRadius: "8px"
    }}>
      <strong>{title}</strong>

      <p style={{ margin: "8px 0", fontSize: "13px", color: "#4b5563" }}>
        Estado: {snapshot.status || "No registrado"}
      </p>

      {items.length === 0 ? (
        <p style={{ color: "#6b7280", fontSize: "13px" }}>
          No hay productos registrados en esta copia.
        </p>
      ) : (
        <div style={{ display: "grid", gap: "10px" }}>
          {items.map((item, index) => (
            <div
              key={item.id || `${item.product_id || item.product_code}-${index}`}
              style={{
                paddingBottom: "10px",
                borderBottom: "1px solid #e5e7eb",
                fontSize: "13px"
              }}
            >
              <strong>
                {item.product_name || item.product_code || "Producto"}
              </strong>

              {item.product_code && (
                <div>Código: {item.product_code}</div>
              )}

              <div>Cantidad: {item.quantity ?? "—"}</div>

              <div>
                Precio unitario: $
                {Number(item.unit_price || 0).toFixed(2)}
              </div>

              <div>
                Subtotal: $
                {Number(item.subtotal || 0).toFixed(2)}
              </div>

              {item.variant_sku && (
                <div>Variante: {item.variant_sku}</div>
              )}

              {item.observations && (
                <div>Observaciones: {item.observations}</div>
              )}
            </div>
          ))}
        </div>
      )}

      <strong style={{ display: "block", marginTop: "12px" }}>
        Total: ${Number(snapshot.total_amount || 0).toFixed(2)}
      </strong>
    </div>
  );
}


export default function OrdersAdmin() {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderHistory, setOrderHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailToast, setEmailToast] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  
  const [customers, setCustomers] = useState([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [productCompanyId, setProductCompanyId] = useState("");

  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [editableItems, setEditableItems] = useState([]);
  const [savingOrder, setSavingOrder] = useState(false);

  const [originalOrderItems, setOriginalOrderItems] = useState([]);
  const [originalOrderTotal, setOriginalOrderTotal] = useState(0);
  const [hasPendingOrderChanges, setHasPendingOrderChanges] = useState(false);

  const [availableProducts, setAvailableProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState(1);

  const [productPage, setProductPage] = useState(1);
  const [productTotalPages, setProductTotalPages] = useState(1);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showProductConfigModal, setShowProductConfigModal] = useState(false);
  const [productSearch, setProductSearch] = useState("");

  const [emailEvents, setEmailEvents] = useState([]);
  const [loadingEmailEvents, setLoadingEmailEvents] = useState(false);
  const [emailEventsError, setEmailEventsError] = useState("");
  
  
  
  // Estados de control para la interfaz optimizada
  const [activeTab, setActiveTab] = useState("actives"); // "actives" o "closed"
  const [orderToClose, setOrderToClose] = useState(null); // Almacena el ID del pedido a cerrar para abrir el modal
  const [isClosing, setIsClosing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const detailRef = useRef(null);

  useEffect(() => {
    if (!isEditingOrder && selectedOrder && detailRef.current) {
      detailRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [selectedOrder, isEditingOrder]);

  async function loadOrders() {
    try {
      setLoading(true);
      const response = await getAdminOrders();
      setOrders(response?.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  async function handleOpenCreateOrder() {
    try {
      setLoadingCustomers(true);
  
      const response = await getUsers();
  
      setCustomers(
        (response?.data || []).filter(
          user => user.role === "customer" && user.is_active === true
        )
      );
  
      setSelectedCustomerId("");
      setSelectedCompanyId("");
      setEditableItems([]);
      setSelectedOrder(null);
      setOrderHistory([]);
      setProductCompanyId("");
      setIsEditingOrder(false);
      setIsCreatingOrder(true);
    } catch (error) {
      console.error("Error al cargar clientes:", error);
      setEmailToast("No se pudieron cargar los clientes.");
    } finally {
      setLoadingCustomers(false);
    }
  }
  
  function handleCancelCreateOrder() {
    setIsCreatingOrder(false);
    setEditableItems([]);
    setSelectedCustomerId("");
    setSelectedCompanyId("");
    setProductCompanyId("");
    setAvailableProducts([]);
    setSelectedProduct(null);
    setSelectedProductId("");
    setSelectedVariantId("");
    setShowProductModal(false);
    setShowProductConfigModal(false);
  }
  
  async function handleViewOrder(orderId) {
    setOrderHistory([]);
    setHistoryError("");
    setLoadingHistory(true);
    setShowHistoryModal(false);
    setEmailEvents([]);
    setEmailEventsError("");
    loadEmailEvents(orderId);
  
    try {
      const [orderResponse, historyResponse] = await Promise.all([
        getAdminOrder(orderId),
        getAdminOrderHistory(orderId)
      ]);
  
      setSelectedOrder(orderResponse.data);
      setOriginalOrderItems(orderResponse.data.items || []);
      setOriginalOrderTotal(Number(orderResponse.data.total_amount || 0));
      setEditableItems([]);
      setHasPendingOrderChanges(false);
      setIsEditingOrder(false);
  
      setOrderHistory(
        historyResponse?.data?.history ??
        historyResponse?.history ??
        []
      );
    } catch (err) {
      console.error("Error al cargar el pedido o su historial:", err);
  
      // Si falla el historial, intentamos mostrar igualmente el pedido.
      try {
        const orderResponse = await getAdminOrder(orderId);

        setSelectedOrder(orderResponse.data);
        setOriginalOrderItems(orderResponse.data.items || []);
        setOriginalOrderTotal(Number(orderResponse.data.total_amount || 0));
        setEditableItems([]);
        setHasPendingOrderChanges(false);
        setIsEditingOrder(false);
      } catch (orderErr) {
        console.error("Error al cargar el pedido:", orderErr);
      }
  
      setHistoryError("No se pudo cargar el historial de cambios.");
    } finally {
      setLoadingHistory(false);
    }
  }


  // Abre el modal de confirmación personalizado
  const triggerCloseModal = (orderId) => {
    setOrderToClose(orderId);
  };

  // Ejecuta la llamada al backend al confirmar en el modal
  async function handleConfirmClose() {
    if (!orderToClose) return;
    
    try {
      setIsClosing(true);
      console.log("DEBUG: Cerrando orden", orderToClose);
      const response = await updateAdminOrderStatus(
        orderToClose,
        "COMPLETED"
      );
      
      console.log("DEBUG: Respuesta del backend:", response);
      
      // 2. Actualizamos el estado local en memoria con el mismo término
      setOrders(prevOrders => 
        prevOrders.map(o => o.id === orderToClose ? { ...o, status: "COMPLETED" } : o)
      );
      
      // 3. Limpiamos los estados de control del modal
      setSelectedOrder(null);
      setOrderToClose(null);   
      
      // 4. Sincronizamos la lista trayendo los datos frescos desde el backend
      await loadOrders();      
      
    } catch (err) {
      console.error("Error al cerrar el pedido:", err);
      alert("Hubo un error al intentar cerrar el pedido en el servidor.");
    } finally {
      setIsClosing(false);
    }
  }

  async function handleApproveCancel(orderId) {
  try {
    await updateAdminOrderStatus(orderId, "CANCELLED");
    setOrders(prev =>
      prev.map(o => o.id === orderId ? { ...o, status: "CANCELLED" } : o)
    );
    if (selectedOrder?.id === orderId) {
      setSelectedOrder(prev => ({ ...prev, status: "CANCELLED" }));
    }
  } catch (err) {
    console.error(err);
    alert("Error al aprobar la cancelación");
  }
}

  async function handleRejectCancel(orderId) {
    try {
      await updateAdminOrderStatus(orderId, "PENDING");
      setOrders(prev =>
        prev.map(o => o.id === orderId ? { ...o, status: "PENDING" } : o)
      );
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(prev => ({ ...prev, status: "PENDING" }));
      }
    } catch (err) {
      console.error(err);
      alert("Error al rechazar la cancelación");
    }
  }
  
  async function handleDownloadPDF() {
    if (!selectedOrder) return;
    
    // Carga jsPDF solo cuando se necesita (code-splitting)
    const { generateOrderPDF } = await import("../../utils/generateOrderPDF");
    await generateOrderPDF(selectedOrder);
  }

  async function handleSaveNotes() {
    if (!selectedOrder) return;
  
    try {
      setSavingNotes(true);
  
      await updateAdminOrder(selectedOrder.id, {
        notes: selectedOrder.notes || ""
      });
  
      setEmailToast("✓ Descripción guardada");
  
    } catch (err) {
  
      console.error("Error al guardar la descripción:", err);
  
      setEmailToast("✗ No se pudo guardar la descripción");
  
    } finally {
  
      setSavingNotes(false);
  
      setTimeout(() => setEmailToast(""), 3000);
    }
  }

  
  
  function handleStartEditOrder() {
    if (
      !selectedOrder ||
      selectedOrder.status?.toUpperCase() === "CANCELLED"
    ) {
      return;
    }
  
    const itemsToEdit = hasPendingOrderChanges
  ? editableItems
  : selectedOrder.items || [];

  setEditableItems(
    itemsToEdit.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
      variant_selection:
        typeof item.variant_selection === "string"
          ? JSON.parse(item.variant_selection || "{}")
          : item.variant_selection || {},
    }))
  );
  
    setSelectedProductId("");
    setSelectedProduct(null);
    setSelectedVariantId("");
    setNewItemQuantity(1);
    setAvailableProducts([]);
    setProductSearch("");
    setProductPage(1);
    setProductTotalPages(1);
    setShowProductModal(false);
    setIsEditingOrder(true);
  }


  async function loadAvailableProducts(
    page = 1,
    search = productSearch,
    companyId = productCompanyId
  ) {
    if (!companyId) {
      setEmailToast("Seleccioná una empresa para cargar sus productos.");
      return;
    }
  
    try {
      setLoadingProducts(true);
  
      const response = await getProducts(
        companyId,
        page,
        20,
        search.trim()
      );
  
      const result = response?.data;
  
      setAvailableProducts(
        (result?.products || []).filter(product => product.is_active)
      );
  
      setProductPage(result?.page || page);
      setProductTotalPages(result?.total_pages || 1);
    } catch (error) {
      console.error("Error al cargar productos:", error);
      setEmailToast("No se pudo cargar el catálogo de productos.");
    } finally {
      setLoadingProducts(false);
    }
  }

  
  async function handleOpenProductModal() {
    const companyId = isCreatingOrder
      ? selectedCompanyId
      : selectedOrder?.company_id;
  
    if (!companyId) {
      setEmailToast("Seleccioná una empresa para continuar.");
      return;
    }
  
    setProductCompanyId(companyId);
    setSelectedProductId("");
    setSelectedProduct(null);
    setSelectedVariantId("");
    setNewItemQuantity(1);
    setProductSearch("");
    setProductPage(1);
    setShowProductConfigModal(false);
    setShowProductModal(true);
  
    await loadAvailableProducts(1, "", companyId);
  }
  
  function handleCloseProductModal() {
    setShowProductModal(false);
    setShowProductConfigModal(false);
    setSelectedProductId("");
    setSelectedProduct(null);
    setSelectedVariantId("");
    setNewItemQuantity(1);
  }
  
  function handleCloseProductConfigModal() {
    setShowProductConfigModal(false);
    setSelectedProductId("");
    setSelectedProduct(null);
    setSelectedVariantId("");
    setNewItemQuantity(1);
  }
  
  async function handleSearchProducts() {
    await loadAvailableProducts(1, productSearch);
  }
  
  async function handleChangeProductPage(nextPage) {
    if (nextPage < 1 || nextPage > productTotalPages) {
      return;
    }
  
    await loadAvailableProducts(nextPage, productSearch);
  }

  
  function handleCancelEditOrder() {
    setSelectedOrder((prev) => ({
      ...prev,
      items: originalOrderItems,
      total_amount: originalOrderTotal,
    }));
  
    setEditableItems([]);
    setHasPendingOrderChanges(false);
    setIsEditingOrder(false);
  }

  function handleConfirmEditOrder() {
    if (savingOrder || !selectedOrder) return;
  
    const updatedItems = editableItems.map((item) => ({
      ...item,
      subtotal:
        Number(item.unit_price || 0) * Number(item.quantity || 0),
    }));
  
    const updatedTotal = updatedItems.reduce(
      (total, item) => total + item.subtotal,
      0
    );
  
    setEditableItems(updatedItems);
  
    setSelectedOrder((prev) => ({
      ...prev,
      items: updatedItems,
      total_amount: updatedTotal,
    }));
  
    setHasPendingOrderChanges(true);
    setIsEditingOrder(false);
  }
  
  
  function handleChangeItemQuantity(itemId, quantity) {
    setEditableItems((items) =>
      items.map((item) => {
        const currentId = item.id || item.tempId;
  
        return currentId === itemId
          ? { ...item, quantity }
          : item;
      })
    );
  }
  
  function handleRemoveOrderItem(itemId) {
    setEditableItems((items) =>
      items.filter((item) => (item.id || item.tempId) !== itemId)
    );
  }


  
  function handleAddProductToOrder() {
    if (!selectedProduct) {
      setEmailToast("Seleccioná un producto.");
      return;
    }
  
    const quantity = Number(newItemQuantity);
  
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setEmailToast("Ingresá una cantidad entera mayor que cero.");
      return;
    }
  
    const activeVariants = (selectedProduct.variants || []).filter(
      (variant) => variant.is_active
    );

    if (activeVariants.length === 0) {
      setEmailToast("Este producto no tiene variantes activas disponibles.");
      return;
    }
    
    const requiresVariant = selectedProduct.has_variants;
  
    let selectedVariant = null;

    if (requiresVariant) {
      selectedVariant = activeVariants.find(
        (variant) => variant.id === selectedVariantId
      );
    
      if (!selectedVariant) {
        setEmailToast("Seleccioná una variante.");
        return;
      }
    } else {
      selectedVariant = activeVariants[0];
    }
  
    const variantSelection = requiresVariant
      ? { variant_id: selectedVariant.id }
      : {};
  
    const duplicate = editableItems.some((item) => {
      if (item.product_id !== selectedProduct.id) {
        return false;
      }
  
      const existingSelection =
        typeof item.variant_selection === "string"
          ? JSON.parse(item.variant_selection || "{}")
          : item.variant_selection || {};
  
      return (
        (existingSelection.variant_id || null) ===
        (variantSelection.variant_id || null)
      );
    });
  
    if (duplicate) {
      setEmailToast(
        "Ese producto y variante ya están en el pedido. Editá su cantidad en la lista."
      );
      return;
    }
  
    setEditableItems((items) => [
      ...items,
      { 
        tempId: crypto.randomUUID(),
        product_id: selectedProduct.id,
        product_name: selectedProduct.name,
        product_code: selectedProduct.code || "",
        quantity,
        unit_price: Number(selectedVariant?.price || 0),
        subtotal: quantity * Number(selectedVariant?.price || 0),
        variant_selection: variantSelection,
        variant_sku: selectedVariant?.sku || null,
      },
    ]);
  
    handleCloseProductConfigModal();
  }

  
  async function handleSaveOrderItems() {
    if (!selectedOrder || savingOrder) return;
  
    if (editableItems.length === 0) {
      setEmailToast("El pedido debe tener al menos un producto.");
      return;
    }
  
    const hasInvalidQuantity = editableItems.some(
      (item) =>
        !Number.isFinite(Number(item.quantity)) ||
        Number(item.quantity) <= 0
    );
  
    if (hasInvalidQuantity) {
      setEmailToast("Todas las cantidades deben ser mayores que cero.");
      return;
    }
  
    const items = editableItems.map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      product_id: item.product_id,
      quantity: Number(item.quantity),
      variant_selection: item.variant_selection || {},
    }));
  
    try {
      setSavingOrder(true);
  
      
      
      const orderId = selectedOrder.id;
      
      await editAdminOrder(orderId, { items });
      
      const [orderResponse, historyResponse] = await Promise.all([
        getAdminOrder(orderId),
        getAdminOrderHistory(orderId),
        loadOrders(),
      ]).then(([order, history]) => [order, history]);
      
      setSelectedOrder(orderResponse.data);
      setOriginalOrderItems(orderResponse.data.items || []);
      setOriginalOrderTotal(Number(orderResponse.data.total_amount || 0));
      setHasPendingOrderChanges(false);
      setOrderHistory(
        historyResponse?.data?.history ??
        historyResponse?.history ??
        []
      );
      setHistoryError("");
      setIsEditingOrder(false);
      setEditableItems([]);
      setEmailToast("✓ Pedido actualizado");
    } catch (err) {
      console.error("Error al editar el pedido:", err);
  
      setEmailToast(
        err.response?.data?.message ||
        err.response?.data?.error ||
        "No se pudo actualizar el pedido."
      );
    } finally {
      setSavingOrder(false);
      setTimeout(() => setEmailToast(""), 4000);
    }
  }

  async function handleCreateOrder() {
    if (savingOrder) return;
  
    if (!selectedCustomerId || !selectedCompanyId) {
      setEmailToast("Seleccioná un cliente y una empresa.");
      return;
    }
  
    if (editableItems.length === 0) {
      setEmailToast("El pedido debe tener al menos un producto.");
      return;
    }
  
    const hasInvalidQuantity = editableItems.some(
      item =>
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0
    );
  
    if (hasInvalidQuantity) {
      setEmailToast("Todas las cantidades deben ser enteras y mayores que cero.");
      return;
    }
  
    const items = editableItems.map(item => ({
      product_id: item.product_id,
      quantity: Number(item.quantity),
      variant_selection: item.variant_selection || {},
      observations: item.observations || ""
    }));
  
    try {
      setSavingOrder(true);
  
      const response = await createAdminOrder({
        user_id: selectedCustomerId,
        company_id: selectedCompanyId,
        items
      });
  
      const createdOrderId = response?.data?.id;
  
      setIsCreatingOrder(false);
      setEditableItems([]);
      setSelectedCustomerId("");
      setSelectedCompanyId("");
      setProductCompanyId("");
  
      await loadOrders();
  
      if (createdOrderId) {
        await handleViewOrder(createdOrderId);
      }
  
      setEmailToast("Pedido creado correctamente.");
    } catch (error) {
      console.error("Error al crear el pedido:", error);
  
      setEmailToast(
        error.response?.data?.message ||
        error.response?.data?.error ||
        "No se pudo crear el pedido."
      );
    } finally {
      setSavingOrder(false);
      setTimeout(() => setEmailToast(""), 4000);
    }
  }

  async function loadEmailEvents(orderId) {
    if (!orderId) return;
  
    try {
      setLoadingEmailEvents(true);
      setEmailEventsError("");
  
      const response = await getAdminOrderEmailEvents(orderId);
  
      setEmailEvents(response?.data?.events || []);
    } catch (error) {
      console.error("Error al cargar seguimiento del email:", error);
      setEmailEventsError("No se pudo cargar el seguimiento del email.");
    } finally {
      setLoadingEmailEvents(false);
    }
  }

  async function handleSendEmail() {
    if (!selectedOrder) return;
    setSendingEmail(true);
    try {
      await sendOrderPDFByEmail(selectedOrder.id);
      setEmailToast("✓ Email enviado a la empresa");
      await loadEmailEvents(selectedOrder.id);
    } catch (err) {
      console.error(err);
      setEmailToast("✗ Error al enviar email");
    } finally {
      setSendingEmail(false);
      setTimeout(() => setEmailToast(""), 3000);
    }
  }

  if (loading) {
    return <div className="admin-orders-page">Cargando pedidos...</div>;
  }

  // Filtrado por pestaña ("Activos" vs "Cerrados") y barra de búsqueda
  
  // Filtrado por pestaña y búsqueda
  const filteredOrders = orders
    .filter(order => {
      const isCompleted = order.status?.toUpperCase() === "COMPLETED";

      const matchesTab =
        activeTab === "closed" ? isCompleted : !isCompleted;

      const searchTerm = search.trim().toLowerCase();

      const matchesSearch =
        order.order_number?.toLowerCase().includes(searchTerm) ||
        order.id?.toLowerCase().includes(searchTerm) ||
        order.company_name?.toLowerCase().includes(searchTerm) ||
        order.customer_email?.toLowerCase().includes(searchTerm);

      return matchesTab && matchesSearch;
    })
    .sort((a, b) => {
      const dateA = new Date(a.created_at).getTime() || 0;
      const dateB = new Date(b.created_at).getTime() || 0;
      return dateB - dateA;
    });

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;

  const paginatedOrders = filteredOrders.slice(
    startIndex,
    startIndex + pageSize
  );


  function formatVariants(variantSelection) {
    if (!variantSelection) return null;
  
    const variants =
      typeof variantSelection === "string"
        ? JSON.parse(variantSelection)
        : variantSelection;
  
    // Ignorar variant_id interno; mostrar solo atributos legibles
    const entries = Object.entries(variants).filter(([key]) => key !== "variant_id");
  
    if (entries.length === 0) return null;
  
    return entries
      .map(([group, value]) => `${group}: ${value}`)
      .join(" · ");
  }

  return (
    <div className="admin-orders-page">

      {!isCreatingOrder && !isEditingOrder && (
      <>
      
      {/* HEADER DE LA PÁGINA CON SELECTOR DE VISTAS */}
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <h1>Pedidos</h1>
        
        <div style={{ display: "flex", gap: "10px" }}>
          <button 
            className={activeTab === "actives" ? "snb-btn" : "snb-btn-secondary"}
            onClick={() => { setActiveTab("actives"); setSelectedOrder(null);
              setCurrentPage(1);
             }}
            style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 15px", height: "42px" }}
          >
            <ClipboardList size={16} />
            Pedidos Activos
          </button>
          <button 
            className={activeTab === "closed" ? "snb-btn" : "snb-btn-secondary"}
            onClick={() => { setActiveTab("closed"); setSelectedOrder(null); }}
            style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 15px", height: "42px" }}
          >
            <History size={16} />
            Historial Cerrados
          </button>
        </div>
      </div>
      </>

      )}


      {isCreatingOrder && (
      <div>
        <div
          className="page-header"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "20px"
          }}
        >
          <h1>Nuevo pedido</h1>
    
          <button
            type="button"
            className="snb-btn-secondary"
            onClick={handleCancelCreateOrder}
            disabled={savingOrder}
          >
            Volver a pedidos
          </button>
        </div>
    
        <div className="order-detail-card create-order-card">
          <h3>Datos del pedido</h3>
        
          <div className="create-order-fields">
            <div className="product-modal-field">
              <label htmlFor="create-order-customer">Cliente</label>
              <select
                id="create-order-customer"
                value={selectedCustomerId}
                disabled={loadingCustomers || editableItems.length > 0}
                onChange={event => {
                  setSelectedCustomerId(event.target.value);
                  setSelectedCompanyId("");
                }}
              >
                <option value="">Seleccionar cliente</option>
                {customers.map(customer => (
                  <option key={customer.id} value={customer.id}>
                    {customer.full_name || "Sin nombre"} — {customer.business_name || "Sin razón social"}
                  </option>
                ))}
              </select>
            </div>
        
            <div className="product-modal-field">
              <label htmlFor="create-order-company">Empresa</label>
              <select
                id="create-order-company"
                value={selectedCompanyId}
                disabled={!selectedCustomerId || editableItems.length > 0}
                onChange={event => setSelectedCompanyId(event.target.value)}
              >
                <option value="">Seleccionar empresa</option>
                {(
                  customers.find(
                    customer => customer.id === selectedCustomerId
                  )?.companies || []
                ).map(company => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        
          {editableItems.length > 0 && (
            <p className="create-order-locked-note">
              Cliente y empresa bloqueados porque ya agregaste productos.
            </p>
          )}
        
          <div className="create-order-products-header">
            <h3>Productos del pedido</h3>
            <button
              type="button"
              className="snb-btn"
              onClick={handleOpenProductModal}
              disabled={savingOrder || !selectedCompanyId}
            >
              + Agregar producto
            </button>
          </div>
        
          {editableItems.length === 0 ? (
            <p className="create-order-empty">
              Seleccioná un cliente y una empresa. Después agregá los productos al pedido.
            </p>
          ) : (
            <div className="create-order-table-wrapper">
              <table className="products-table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Precio unitario</th>
                    <th>Cantidad</th>
                    <th>Subtotal</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
        
                <tbody>
                  {editableItems.map(item => (
                    <tr key={item.tempId}>
                      <td>
                        {item.product_name}
                        {item.variant_sku && (
                          <div>SKU: {item.variant_sku}</div>
                        )}
                      </td>
        
                      <td>${Number(item.unit_price).toFixed(2)}</td>
        
                      <td>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={item.quantity}
                          onChange={event =>
                            handleChangeItemQuantity(
                              item.tempId,
                              event.target.value
                            )
                          }
                          style={{ width: "90px", padding: "6px" }}
                        />
                      </td>
        
                      <td>
                        $
                        {(
                          Number(item.unit_price || 0) *
                          Number(item.quantity || 0)
                        ).toFixed(2)}
                      </td>
        
                      <td>
                        <button
                          type="button"
                          className="snb-btn-secondary"
                          onClick={() => handleRemoveOrderItem(item.tempId)}
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        
          <div className="create-order-footer">
            <strong>
              Total estimado: $
              {editableItems
                .reduce(
                  (total, item) =>
                    total +
                    Number(item.unit_price || 0) *
                      Number(item.quantity || 0),
                  0
                )
                .toFixed(2)}
            </strong>
        
            <div>
              <button
                type="button"
                className="snb-btn-secondary"
                onClick={handleCancelCreateOrder}
                disabled={savingOrder}
              >
                Cancelar
              </button>
        
              <button
                type="button"
                className="snb-btn"
                onClick={handleCreateOrder}
                disabled={
                  savingOrder ||
                  editableItems.length === 0 ||
                  !selectedCustomerId ||
                  !selectedCompanyId
                }
              >
                {savingOrder ? "Creando..." : "Confirmar pedido"}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
       
      {!isCreatingOrder && !isEditingOrder && (
      <>
      {/* CARD CON MÉTRICAS EN TIEMPO REAL */}
      <div className="orders-summary-card">
        <ClipboardList size={40} />
        <div>
          <h3>{activeTab === "actives" ? "Pedidos en cola" : "Pedidos en el historial"}</h3>
          <span>{filteredOrders.length}</span>
        </div>
      </div>

      {/* BUSCADOR Y CREACIÓN DE PEDIDOS */}
      <div className="orders-toolbar">
        <input
          className="orders-search"
          placeholder="Buscar por empresa o cliente..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCurrentPage(1);
          }}
        />
      
        <button
          type="button"
          className="snb-btn"
          onClick={handleOpenCreateOrder}
        >
          + Crear pedido
        </button>
      </div>

      {/* TABLA PRINCIPAL DE CONTROL */}
      <table className="orders-table">
        <thead>
          <tr>
            <th>N° Pedido</th>
            <th>Empresa</th>
            <th>Cliente</th>
            <th>Estado</th>
            <th>Total</th>
            <th>Fecha</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {paginatedOrders.map(order => (
            <tr key={order.id}>
              <td>
                {order.order_number || `#${order.id.slice(0, 8).toUpperCase()}`}
              </td>
              <td>{order.company_name}</td>
              <td>{order.customer_email}</td>
              <td>
              <span
                className="status-badge"
                style={{
                  background:
                    order.status?.toUpperCase() === "CANCEL_REQUESTED" ? "#f97316" :
                    order.status?.toUpperCase() === "COMPLETED" ? "#2e7d32" :
                    order.status?.toUpperCase() === "CANCELLED" ? "#ef4444" :
                    "#6b7280",
                  color: "white",
                  padding: "4px 12px",
                  borderRadius: "20px",
                  fontSize: "13px",
                  fontWeight: 600
                }}
              >
                {order.status}
              </span>
              </td>
              <td>${order.total_amount}</td>
              <td>{new Date(order.created_at).toLocaleDateString()}</td>
              <td>
                <button className="snb-btn" onClick={() => handleViewOrder(order.id)}>
                  Ver detalle
                </button>
              </td>
            </tr>
          ))}
          {filteredOrders.length === 0 && (
            <tr>
              <td colSpan="7" style={{ textAlign: "center", padding: "30px", color: "#666" }}>
                No se encontraron pedidos en esta sección.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginTop: "16px",
          marginBottom: "24px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <label htmlFor="orders-page-size">Pedidos por página:</label>
          <select
            id="orders-page-size"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
          >
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </div>
    
        <span style={{ fontSize: "14px", color: "#6b7280" }}>
          {filteredOrders.length === 0
            ? "Sin resultados"
            : `Mostrando ${startIndex + 1}–${Math.min(
                startIndex + pageSize,
                filteredOrders.length
              )} de ${filteredOrders.length} pedidos`}
        </span>
    
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            className="snb-btn-secondary"
            disabled={safeCurrentPage <= 1}
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
          >
            Anterior
          </button>
    
          <span style={{ fontSize: "14px" }}>
            Página {safeCurrentPage} de {totalPages}
          </span>
    
          <button
            type="button"
            className="snb-btn-secondary"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
          >
            Siguiente
          </button>
        </div>
      </div>

      {/* DETALLE COMPLETO DEL PEDIDO SELECCIONADO */}
      {selectedOrder && (
         <div ref={detailRef} className="order-detail-card" style={{ marginTop: "30px", borderTop: "4px solid #6b1426" }}>
          <div
            className="order-detail-header"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div className="order-number">
              Pedido {selectedOrder.order_number || `#${selectedOrder.id.slice(0, 8).toUpperCase()}`}
            </div>
          
            <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
              <div className="order-status">
                {selectedOrder.status?.toUpperCase() === "COMPLETED"
                  ? "COMPLETED"
                  : selectedOrder.status}
              </div>
          
              <button
                type="button"
                onClick={() => {
                  setSelectedOrder(null);
                  setIsEditingOrder(false);
                  setEditableItems([]);
                  setHasPendingOrderChanges(false);
                  setShowHistoryModal(false);
                }}
                title="Cerrar detalle"
                aria-label="Cerrar detalle"
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#6b7280",
                  fontSize: "24px",
                  fontWeight: "600",
                  cursor: "pointer",
                  lineHeight: 1,
                  padding: "4px 8px",
                }}
              >
                ×
              </button>
            </div>
          </div>
        
          <div className="order-info-grid">
            <div className="order-info-item">
              <span className="order-info-label">Cliente</span>
              <span className="order-info-value">{selectedOrder.customer_email}</span>
            </div>
            <div className="order-info-item">
              <span className="order-info-label">Empresa</span>
              <span className="order-info-value">{selectedOrder.company_name}</span>
            </div>
            <div className="order-info-item">
              <span className="order-info-label">Fecha</span>
              <span className="order-info-value">{new Date(selectedOrder.created_at).toLocaleDateString()}</span>
            </div>
            <div className="order-info-item">
              <span className="order-info-label">
                Descripción para el fabricante
              </span>
            
              <textarea
                maxLength={NOTES_MAX_LENGTH}
                value={selectedOrder.notes || ""}
                onChange={(e) =>
                  setSelectedOrder(prev => ({
                    ...prev,
                    notes: e.target.value
                  }))
                }
                placeholder="Agrega una descripción o instrucciones para el fabricante..."
                rows={4}
                style={{
                  width: "100%",
                  marginTop: "6px",
                  padding: "10px",
                  border: "1px solid #d1d5db",
                  borderRadius: "6px",
                  resize: "vertical",
                  fontFamily: "inherit",
                  fontSize: "14px",
                  boxSizing: "border-box"
                }}
              />
              <div
                style={{
                  marginTop: "4px",
                  textAlign: "right",
                  fontSize: "12px",
                  color: (selectedOrder.notes || "").length >= NOTES_MAX_LENGTH
                    ? "#b91c1c"
                    : "#6b7280"
                }}
              >
                {(selectedOrder.notes || "").length.toLocaleString("es-AR")} / 1.000 caracteres
              </div>
            
              <button
                className="snb-btn"
                onClick={handleSaveNotes}
                disabled={savingNotes}
                style={{
                  marginTop: "8px"
                }}
              >
                {savingNotes ? "Guardando..." : "Guardar descripción"}
              </button>
            </div>
          </div>

          {selectedOrder.customer_notes && (
            <div style={{
              background: "#fef3c7",
              borderLeft: "4px solid #f59e0b",
              padding: "12px 16px",
              marginBottom: "20px",
              borderRadius: "4px"
            }}>
              <strong style={{ color: "#92400e", fontSize: "13px" }}>📝 Nota del cliente:</strong>
              <p style={{ margin: "4px 0 0 0", color: "#78350f", fontSize: "14px" }}>
                {selectedOrder.customer_notes}
              </p>
            </div>
          )}
        
          <div className="email-tracking">
            <div className="email-tracking-header">
              <h3>Seguimiento del correo</h3>
          
              <button
                type="button"
                className="snb-btn-secondary"
                onClick={() => loadEmailEvents(selectedOrder.id)}
                disabled={loadingEmailEvents}
              >
                {loadingEmailEvents ? "Actualizando..." : "Actualizar"}
              </button>
            </div>
          
            {loadingEmailEvents && emailEvents.length === 0 && (
              <p>Cargando eventos...</p>
            )}
          
            {emailEventsError && (
              <p className="email-tracking-error">{emailEventsError}</p>
            )}
          
            {!loadingEmailEvents && !emailEventsError && emailEvents.length === 0 && (
              <p className="email-tracking-empty">
                Todavía no hay eventos registrados para este pedido.
              </p>
            )}
          
            {emailEvents.length > 0 && (
              <div className="email-tracking-list">
                {[...emailEvents].reverse().map((event) => {
                  const labels = {
                    SEND: "Enviado por SES",
                    DELIVERY: "Entregado al servidor destinatario",
                    BOUNCE: "Correo rebotado",
                    COMPLAINT: "Reportado como spam",
                    REJECT: "Rechazado por SES",
                  };
          
                  return (
                    <div className="email-tracking-event" key={event.id}>
                      <strong>
                        {labels[event.event_type] || event.event_type}
                      </strong>
          
                      <span>{event.recipient_email}</span>
          
                      <small>
                        {new Date(event.event_at).toLocaleString("es-AR")}
                      </small>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          
          <div style={{ margin: "24px 0" }}>
            <button
              type="button"
              className="snb-btn-secondary"
              onClick={() => setShowHistoryModal(true)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <History size={16} />
              Ver historial de cambios
            </button>
          </div>
          
          {showHistoryModal && (
            <div
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setShowHistoryModal(false);
                }
              }}
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(0, 0, 0, 0.55)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                padding: "20px",
                zIndex: 2000,
              }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="order-history-title"
                style={{
                  width: "min(900px, 100%)",
                  maxHeight: "85vh",
                  overflowY: "auto",
                  background: "#fff",
                  borderRadius: "12px",
                  padding: "24px",
                  boxShadow: "0 10px 35px rgba(0,0,0,0.25)",
                }}
              >
                <header
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                    marginBottom: "20px",
                  }}
                >
                  <h2 id="order-history-title" style={{ margin: 0 }}>
                    <History
                      size={20}
                      style={{ verticalAlign: "middle", marginRight: "8px" }}
                    />
                    Historial de cambios
                  </h2>
          
                  <button
                    type="button"
                    className="snb-btn-secondary"
                    onClick={() => setShowHistoryModal(false)}
                  >
                    Cerrar
                  </button>
                </header>
          
                {loadingHistory && <p>Cargando historial...</p>}
          
                {!loadingHistory && historyError && (
                  <p style={{ color: "#b91c1c" }}>{historyError}</p>
                )}
          
                {!loadingHistory && !historyError && orderHistory.length === 0 && (
                  <p style={{ color: "#6b7280" }}>
                    No hay eventos de historial registrados para este pedido.
                  </p>
                )}
          
                {!loadingHistory && orderHistory.length > 0 && (
                  <div style={{ display: "grid", gap: "16px" }}>
                    {orderHistory.map((event) => (
                      <div
                        key={event.id}
                        style={{
                          padding: "16px",
                          background: "#f9fafb",
                          border: "1px solid #d1d5db",
                          borderRadius: "8px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: "12px",
                            flexWrap: "wrap",
                            marginBottom: "12px",
                          }}
                        >
                          <strong>
                            {event.action === "CREATED"
                              ? "Pedido creado"
                              : event.action === "UPDATED"
                                ? "Pedido modificado por administración"
                                : event.action}
                          </strong>
          
                          <span style={{ fontSize: "13px", color: "#6b7280" }}>
                            {event.created_at
                              ? new Date(event.created_at).toLocaleString()
                              : "Fecha no disponible"}
                          </span>
                        </div>
          
                        {event.admin_user_id && (
                          <p style={{ fontSize: "12px", color: "#6b7280" }}>
                            ID del administrador: {event.admin_user_id}
                          </p>
                        )}
          
                        {event.before_data && event.after_data ? (
                          <div
                            style={{
                              display: "flex",
                              gap: "12px",
                              flexWrap: "wrap",
                            }}
                          >
                            <HistorySnapshot
                              title="Antes de la modificación"
                              snapshot={event.before_data}
                            />
          
                            <HistorySnapshot
                              title="Después de la modificación"
                              snapshot={event.after_data}
                            />
                          </div>
                        ) : event.after_data ? (
                          <HistorySnapshot
                            title="Estado registrado"
                            snapshot={event.after_data}
                          />
                        ) : (
                          <p style={{ color: "#6b7280", fontSize: "13px" }}>
                            Este evento no tiene snapshots guardados.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

        <h3>Productos</h3>
        <table className="products-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Cantidad</th>
              <th>Precio</th>
              <th>Subtotal</th>
            </tr>
          </thead>
        
          <tbody>
            {(selectedOrder.items || []).map((item, index) => (
              <tr key={item.id || `${item.product_name}-${index}`}>
                <td>
                  <div>{item.product_name}</div>
        
                  {item.variant_sku && (
                    <div
                      style={{
                        fontSize: "13px",
                        color: "#2563eb",
                        fontWeight: 600,
                        marginTop: "4px",
                      }}
                    >
                      SKU: {item.variant_sku}
                    </div>
                  )}
        
                  {formatVariants(item.variant_selection) && (
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#666",
                        marginTop: "4px",
                      }}
                    >
                      {formatVariants(item.variant_selection)}
                    </div>
                  )}
                </td>
        
                <td>{item.quantity}</td>
                <td>${Number(item.unit_price).toFixed(2)}</td>
                <td>${Number(item.subtotal).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        
      <div
        style={{
          display: "flex",
          gap: "12px",
          marginTop: "12px",
          alignItems: "center",
        }}
      >
        {selectedOrder.status?.toUpperCase() !== "CANCELLED" && (
          <button
            type="button"
            className="snb-btn"
            onClick={handleStartEditOrder}
          >
            Editar pedido
          </button>
        )}
      
        {hasPendingOrderChanges && (
          <button
            type="button"
            className="snb-btn"
            onClick={handleSaveOrderItems}
            disabled={savingOrder}
          >
            {savingOrder ? "Guardando..." : "Guardar pedido"}
          </button>
        )}
      </div>
          

      
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "20px" }}>
            <div className="order-total" style={{ margin: 0 }}>
              Total: ${selectedOrder.total_amount}
            </div>
            <div style={{ display: "flex", gap: "10px" }}>
            <button
              className="snb-btn-secondary"
              onClick={handleDownloadPDF}
              style={{ display: "flex", alignItems: "center", gap: "8px" }}
            >
              Descargar PDF
            </button>

            <button
              className="snb-btn"
              onClick={handleSendEmail}
              disabled={sendingEmail}
              style={{ display: "flex", alignItems: "center", gap: "8px" }}
            >
              {sendingEmail ? "Enviando..." : "Enviar por email"}
            </button>
            </div>

            {/* BOTÓN NATIVO PARA EJECUTAR EL CIERRE PROPIO */}
            {selectedOrder.status?.toUpperCase() === "CANCEL_REQUESTED" ? (
              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  className="snb-btn"
                  onClick={() => handleApproveCancel(selectedOrder.id)}
                  style={{ backgroundColor: "#ef4444", display: "flex", alignItems: "center", gap: "8px" }}
                >
                  Aprobar cancelación
                </button>
                <button
                  className="snb-btn-secondary"
                  onClick={() => handleRejectCancel(selectedOrder.id)}
                >
                  Rechazar solicitud
                </button>
              </div>
            ) : (
              selectedOrder.status?.toUpperCase() !== "COMPLETED" && (
                <button 
                  className="snb-btn" 
                  onClick={() => triggerCloseModal(selectedOrder.id)}
                  style={{ 
                    backgroundColor: "#2e7d32", 
                    display: "flex", 
                    alignItems: "center", 
                    gap: "8px",
                    padding: "10px 20px"
                  }}
                >
                  <CheckCircle2 size={16} />
                  Cerrar Pedido
                </button>
              )
            )}
          </div>
        </div>
      )}
      </>
      )}

      {/* PANTALLA INDEPENDIENTE DE EDICIÓN */}
      {isEditingOrder && selectedOrder && (
        <div>
          <div
            className="page-header"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "20px",
            }}
          >
            <h1>
              Editar pedido {selectedOrder.order_number || `#${selectedOrder.id.slice(0, 8).toUpperCase()}`}
            </h1>
          </div>

          <div className="order-detail-card create-order-card">
            <h3>Productos del pedido</h3>

            <div className="create-order-products-header">
              <span>Modificá las cantidades, eliminá productos o agregá nuevos.</span>

              <button
                type="button"
                className="snb-btn"
                onClick={handleOpenProductModal}
                disabled={savingOrder}
              >
                + Agregar producto
              </button>
            </div>

            {editableItems.length === 0 ? (
              <p className="create-order-empty">
                No hay productos en el pedido. Podés agregar productos al catálogo.
              </p>
            ) : (
              <div className="create-order-table-wrapper">
                <table className="products-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Precio unitario</th>
                      <th>Cantidad</th>
                      <th>Subtotal</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>

                  <tbody>
                    {editableItems.map((item) => (
                      <tr key={item.id || item.tempId}>
                        <td>
                          <div>{item.product_name}</div>

                          {item.variant_sku && (
                            <div style={{ fontSize: "12px", color: "#2563eb" }}>
                              SKU: {item.variant_sku}
                            </div>
                          )}

                          {formatVariants(item.variant_selection) && (
                            <div style={{ fontSize: "12px", color: "#666" }}>
                              {formatVariants(item.variant_selection)}
                            </div>
                          )}
                        </td>

                        <td>${Number(item.unit_price || 0).toFixed(2)}</td>

                        <td>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.quantity}
                            onChange={(event) =>
                              handleChangeItemQuantity(
                                item.id || item.tempId,
                                event.target.value
                              )
                            }
                            style={{ width: "90px", padding: "6px" }}
                          />
                        </td>

                        <td>
                          $
                          {(
                            Number(item.unit_price || 0) *
                            Number(item.quantity || 0)
                          ).toFixed(2)}
                        </td>

                        <td>
                          <button
                            type="button"
                            className="snb-btn-secondary"
                            onClick={() =>
                              handleRemoveOrderItem(item.id || item.tempId)
                            }
                          >
                            Eliminar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="create-order-footer">
              <strong>
                Total estimado: $
                {editableItems
                  .reduce(
                    (total, item) =>
                      total +
                      Number(item.unit_price || 0) *
                        Number(item.quantity || 0),
                    0
                  )
                  .toFixed(2)}
              </strong>

              <div>
                <button
                  type="button"
                  className="snb-btn-secondary"
                  onClick={handleConfirmEditOrder}
                  disabled={savingOrder}
                >
                  Confirmar
                </button>

                <button
                  type="button"
                  className="snb-btn-secondary"
                  onClick={handleCancelEditOrder}
                  disabled={savingOrder}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* MODAL DE CONFIRMACIÓN CUSTOM (SUSTITUYE AL CONFIRM NATIVO) */}
      {orderToClose && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          backgroundColor: "rgba(0, 0, 0, 0.4)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 1000
        }}>
          <div className="product-form-card" style={{ 
            width: "450px", 
            padding: "30px", 
            textAlign: "center",
            boxShadow: "0px 4px 20px rgba(0,0,0,0.15)",
            borderTop: "4px solid #6b1426",
            backgroundColor: "#fff",
            borderRadius: "8px"
          }}>
            <h3 style={{ color: "#6b1426", marginBottom: "15px" }}>¿Cerrar este pedido?</h3>
            <p style={{ fontSize: "14px", color: "#555", marginBottom: "25px", lineHeight: "1.5" }}>
              Esta acción moverá el pedido al <strong>Historial de Cerrados</strong> para mantener limpia la cola de trabajo activa.
            </p>
            
            <div style={{ display: "flex", justifyContent: "center", gap: "15px" }}>
              <button 
                className="snb-btn" 
                onClick={handleConfirmClose}
                disabled={isClosing}
                style={{ backgroundColor: "#2e7d32", minWidth: "110px" }}
              >
                {isClosing ? "Cerrando..." : "Confirmar"}
              </button>
              <button 
                className="snb-btn-secondary" 
                onClick={() => setOrderToClose(null)}
                disabled={isClosing}
                style={{ minWidth: "110px" }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      
      {showProductModal && (
        <div
          className="product-modal-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              handleCloseProductModal();
            }
          }}
        >
          <section
            className="product-modal product-picker-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
          >
            <header className="product-modal-header">
              <div>
                <h2 id="product-modal-title">Catálogo de productos</h2>
                <p>Seleccioná un producto para configurar el pedido.</p>
              </div>
      
              <button
                type="button"
                onClick={handleCloseProductModal}
                aria-label="Cerrar catálogo"
              >
                ×
              </button>
            </header>
      
            <div className="product-modal-search">
              <input
                type="search"
                value={productSearch}
                onChange={event => setProductSearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    handleSearchProducts();
                  }
                }}
                placeholder="Buscar por nombre o código..."
              />
      
              <button
                type="button"
                onClick={handleSearchProducts}
                disabled={loadingProducts}
              >
                Buscar
              </button>
            </div>
      
            {loadingProducts ? (
              <p>Cargando productos...</p>
            ) : availableProducts.length === 0 ? (
              <p>No se encontraron productos disponibles.</p>
            ) : (
              <div className="product-modal-list">
                {availableProducts.map(product => (
                  <button
                    key={product.id}
                    type="button"
                    className="product-catalog-row"
                    onClick={() => {
                      const activeVariants = (product.variants || []).filter(
                        (variant) => variant.is_active !== false
                      );
                    
                      setSelectedProductId(product.id);
                      setSelectedProduct(product);
                      setSelectedVariantId(
                        product.has_variants
                          ? activeVariants[0]?.id || ""
                          : ""
                      );
                      setNewItemQuantity(1);
                      setShowProductConfigModal(true);
                    }}
                  >
                    <div className="product-catalog-info">
                      <img
                        className="product-catalog-image"
                        src={product.image_url || "/product-placeholder.png"}
                        alt={product.name}
                        onError={event => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = "/product-placeholder.png";
                        }}
                      />
                    
                      <div className="product-catalog-details">
                        <strong>{product.name}</strong>
                        <span>Código: {product.code || "Sin código"}</span>
                      </div>
                    </div>
      
                    <span className="product-catalog-action">
                      Seleccionar →
                    </span>
                  </button>
                ))}
              </div>
            )}
      
            <footer className="product-modal-footer product-catalog-footer">
              <div className="product-catalog-pagination">
                <button
                  type="button"
                  onClick={() => handleChangeProductPage(productPage - 1)}
                  disabled={loadingProducts || productPage <= 1}
                  aria-label="Página anterior"
                >
                  ←
                </button>
            
                <span>
                  {productPage} / {productTotalPages}
                </span>
            
                <button
                  type="button"
                  onClick={() => handleChangeProductPage(productPage + 1)}
                  disabled={
                    loadingProducts || productPage >= productTotalPages
                  }
                  aria-label="Página siguiente"
                >
                  →
                </button>
              </div>
            
              <button
                type="button"
                className="snb-btn"
                onClick={handleCloseProductModal}
              >
                Confirmar
              </button>
            </footer>
          </section>
        </div>
      )}

      {showProductConfigModal && selectedProduct && (
        <div
          className="product-modal-overlay product-config-overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget) {
              handleCloseProductConfigModal();
            }
          }}
        >
          <section
            className="product-modal product-config-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-config-title"
          >
            <header className="product-modal-header">
              <div>
                <h2 id="product-config-title">Configurar producto</h2>
                <p>{selectedProduct.name}</p>
              </div>
      
              <button
                type="button"
                onClick={handleCloseProductConfigModal}
                aria-label="Cerrar configuración"
              >
                ×
              </button>
            </header>
      
            <div className="product-config-content">
              <p>
                <strong>Código:</strong>{" "}
                {selectedProduct.code || "Sin código"}
              </p>
      
              {selectedProduct.has_variants ? (
                <div className="product-modal-field">
                  <label>Presentación</label>
      
                  <div className="product-variant-grid">
                    {(selectedProduct.variants || [])
                      .filter(variant => variant.is_active !== false)
                      .map(variant => (
                        <button
                          key={variant.id}
                          type="button"
                          className={`product-variant-option ${
                            selectedVariantId === variant.id ? "selected" : ""
                          }`}
                          onClick={() => setSelectedVariantId(variant.id)}
                        >
                          <span className="product-variant-check">
                            {selectedVariantId === variant.id ? "✓" : ""}
                          </span>
      
                          <strong>
                            {variant.attributes &&
                            Object.keys(variant.attributes).length > 0
                              ? Object.entries(variant.attributes)
                                  .map(([key, value]) => `${key}: ${value}`)
                                  .join(" · ")
                              : variant.sku || "Presentación"}
                          </strong>
      
                          {variant.sku && (
                            <small>SKU: {variant.sku}</small>
                          )}
      
                          <span className="product-variant-price">
                            ${Number(variant.price || 0).toLocaleString("es-AR")}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              ) : (
                <p>Producto de presentación única.</p>
              )}
      
              <div className="product-modal-field product-picker-quantity">
                <label htmlFor="product-quantity">Cantidad</label>
      
                <input
                  id="product-quantity"
                  type="number"
                  min="1"
                  step="1"
                  value={newItemQuantity}
                  onChange={event => setNewItemQuantity(event.target.value)}
                />
              </div>
      
              {(() => {
                const activeVariants = (selectedProduct.variants || []).filter(
                  variant => variant.is_active !== false
                );
      
                const selectedVariant = selectedProduct.has_variants
                  ? activeVariants.find(
                      variant => variant.id === selectedVariantId
                    )
                  : activeVariants[0];
      
                const unitPrice = Number(selectedVariant?.price || 0);
                const quantity = Number(newItemQuantity);
      
                return (
                  <div className="product-config-summary">
                    <div>
                      <span>Precio unitario</span>
                      <strong>${unitPrice.toLocaleString("es-AR")}</strong>
                    </div>
      
                    <div>
                      <span>Subtotal estimado</span>
                      <strong>
                        $
                        {(
                          unitPrice *
                          (Number.isFinite(quantity) ? quantity : 0)
                        ).toLocaleString("es-AR")}
                      </strong>
                    </div>
                  </div>
                );
              })()}
            </div>
      
            <footer className="product-modal-footer">
              <button
                type="button"
                onClick={handleCloseProductConfigModal}
              >
                Cancelar
              </button>
      
              <button
                type="button"
                className="snb-btn"
                onClick={handleAddProductToOrder}
                disabled={
                  !selectedProduct ||
                  (selectedProduct.has_variants && !selectedVariantId)
                }
              >
                Agregar al pedido
              </button>
            </footer>
          </section>
        </div>
      )}

      {emailToast && <div className="toast">{emailToast}</div>}

    </div>
  );
}