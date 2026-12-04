import api from "../api/api";

export async function getAdminOrders() {
  const response = await api.get("/admin/orders");
  return response.data;
}

export async function getAdminOrder(orderId) {
  const response = await api.get(`/admin/orders/${orderId}`);
  return response.data;
}

// NUEVA FUNCIÓN: Envía el nuevo estado a tu API de Node/Express o Lambda
export async function updateAdminOrderStatus(orderId, status) {
  const response = await api.patch(`/admin/orders/${orderId}`, { status });
  return response.data;
}

export async function sendOrderPDFByEmail(orderId) {
  const response = await api.post(`/admin/orders/${orderId}/send-pdf`);
  return response.data;
}

export async function updateAdminOrder(orderId, data) {
  const response = await api.patch(`/admin/orders/${orderId}`, data);
  return response.data;
}

export async function editAdminOrder(orderId, data) {
  const response = await api.patch(
    `/admin/orders/${orderId}/edit`,
    data
  );

  return response.data;
}


export async function getAdminOrderHistory(orderId) {
  const response = await api.get(`/admin/orders/${orderId}/history`);
  return response.data;
}

export async function createAdminOrder(data) {
  const response = await api.post("/admin/orders", data);
  return response.data;
}

export async function getAdminOrderEmailEvents(orderId) {
  const response = await api.get(
    `/admin/orders/${orderId}/email-events`
  );

  return response.data;
}
