import { useCallback, useEffect, useState, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  getProducts,
  importProductsExcel,
  getImportPresignedUrl
} from "../../services/adminProductService";
import { getCompanies } from "../../services/adminCompanyService";
import { Upload } from "lucide-react";
import "./Products.css";

export default function AdminProducts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  const [searching, setSearching] = useState(false);
  const isFirstLoad = useRef(true);
  const [initialLoading, setInitialLoading] = useState(true);

  
  // Paginación y filtros
  const initialPage = Number(searchParams.get("page")) || 1;
  const initialCompany = searchParams.get("company") || "";
  
  const [page, setPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(1);
  const [filterCompany, setFilterCompany] = useState(initialCompany);
  const [sortBy, setSortBy] = useState("default");

  // Estados de formularios
  const [showImportForm, setShowImportForm] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [excelFile, setExcelFile] = useState(null);

  // Cargar productos
  const loadProducts = useCallback(async () => {
    try {
      if (isFirstLoad.current) {
        setSearching(true);
      }
  
      const companyId = filterCompany || null;
  
      const productsData = await getProducts(
        companyId,
        page,
        20,
        search
      );
  
      const payload = productsData?.data || {};
  
      setProducts(payload.products || []);
      setTotalPages(payload.total_pages || 1);
  
    } catch (err) {
      console.error("Error cargando productos:", err);
      setProducts([]);
      setTotalPages(1);
    } finally {
      setSearching(false);
      setInitialLoading(false);
      isFirstLoad.current = false;
    }
  }, [filterCompany, page, search]);

// Cargar empresas - INDEPENDIENTE
  async function loadCompanies() {
    try {
      const companiesRes = await getCompanies();
      console.log("RAW companiesRes:", companiesRes);
      console.log("typeof companiesRes:", typeof companiesRes);
      
      let parsed = companiesRes;
      if (typeof companiesRes === 'string') {
        parsed = JSON.parse(companiesRes);
      }
      
      setCompanies(parsed?.data || []);
    } catch (e) {
      console.error("Error cargando empresas:", e);
      setCompanies([]);
    }
  }
  
  // Efecto de empresas
  useEffect(() => {
    void Promise.resolve().then(loadCompanies);
  }, []);
  
  // Efecto de búsqueda
  useEffect(() => {
    if (isFirstLoad.current) return;
  
    const timeout = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 800);
  
    return () => clearTimeout(timeout);
  }, [searchInput]);

  // Efecto de paginación y filtros
  useEffect(() => {
    const params = new URLSearchParams();
  
    params.set("page", page);
  
    if (filterCompany) {
      params.set("company", filterCompany);
    }
  
    setSearchParams(params, { replace: true });
  }, [page, filterCompany, setSearchParams]);

  function handleExcelSelected(e) {
    const file = e.target.files?.[0];
  
    if (!file) return;
  
    setExcelFile(file);
  }

  async function handleProcessImport() {
    if (!excelFile) {
      setToast("Seleccioná un archivo Excel");
      return;
    }
  
    if (!filterCompany) {
      setToast("Seleccioná una empresa");
      return;
    }
  
    try {
      setIsImporting(true);
  
      // 1. Obtener URL firmada
      const presigned = await getImportPresignedUrl(
        filterCompany,
        excelFile.name
      );
  
      const { upload_url, s3_key } = presigned;
  
      // 2. Subir archivo a S3
      await fetch(upload_url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/octet-stream"
        },
        body: excelFile,
      });
  
      // 3. Iniciar importación
      await importProductsExcel(
        filterCompany,
        s3_key
      );
  
      setToast("Importación iniciada correctamente");
      setShowImportForm(false);
      setExcelFile(null);
  
      await loadProducts();
  
    } catch (err) {
      console.error(err);
      setToast("Error al importar productos");
    } finally {
      setIsImporting(false);
  
      setTimeout(() => {
        setToast("");
      }, 2500);
    }
  }
  
  // Efecto de carga de productos
  useEffect(() => {
    void Promise.resolve().then(loadProducts);
  }, [loadProducts]);

  // Lógica de filtrado y ordenamiento en cliente (similar a customer)
  let processedProducts = products;

  if (sortBy === "alpha-asc") processedProducts.sort((a, b) => a.name.localeCompare(b.name));
  else if (sortBy === "alpha-desc") processedProducts.sort((a, b) => b.name.localeCompare(a.name));

  // ... (aquí mantén tu lógica de handleProcessImport y otros handlers)

  if (initialLoading) {
    return <p className="catalog-loading">Cargando catálogo administrativo...</p>;
  }

  return (
    <div className="catalog-wrapper">
      <div className="catalog-header">
        <h1>Gestión de Productos</h1>
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            className="snb-btn-secondary"
            onClick={() => {
          
              if (!filterCompany) {
          
                setToast("⚠️ Seleccioná una empresa antes de importar productos.");
          
                setTimeout(() => {
                  setToast("");
                }, 3000);
          
                return;
              }
          
              setShowImportForm(true);
          
            }}
          >
            <Upload size={16} />
            Importar Excel
          </button>
          <button
            className="snb-btn"
            onClick={() => navigate("/admin/products/new")}
          >
            Nuevo producto
          </button>
        </div>
      </div>

      {/* REUTILIZAMOS LA BARRA DE HERRAMIENTAS DE CUSTOMER */}
      <div className="catalog-toolbar">
        <input
          className="catalog-search"
          placeholder="Buscar por nombre o código..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <div className="toolbar-filters">
          <select
              value={filterCompany}
              onChange={(e) => {
                setFilterCompany(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas las empresas</option>
          
              {companies.map(c=>(
                  <option
                      key={c.id}
                      value={c.id}
                  >
                      {c.name}
                  </option>
              ))}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="default">Relevancia</option>
            <option value="alpha-asc">A - Z</option>
            <option value="alpha-desc">Z - A</option>
          </select>
        </div>
      </div>

      {searching && (
        <div style={{ textAlign: "center", padding: "12px", color: "#666", fontSize: "14px" }}>
          Buscando productos...
        </div>
      )}

      {showImportForm && (
      <div className="modal-overlay">
    
        <div className="import-modal">
    
          <h2>Importar productos</h2>

          <p
            style={{
              marginBottom: "20px",
              color: "#555"
            }}
          >
            Empresa seleccionada:
            <strong>
              {" "}
              {companies.find(c => c.id === filterCompany)?.name}
            </strong>
          </p>
    
          <p>
            Seleccione un archivo Excel (.xlsx)
          </p>
    
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleExcelSelected}
          />
    
          {excelFile && (
            <p className="selected-file">
              {excelFile.name}
            </p>
          )}
    
          <div className="modal-buttons">
    
            <button
              className="snb-btn-secondary"
              onClick={()=>{
                setShowImportForm(false);
                setExcelFile(null);
              }}
            >
              Cancelar
            </button>
    
            <button
              className="snb-btn"
              disabled={isImporting}
              onClick={handleProcessImport}
            >
              {isImporting
                ? "Importando..."
                : "Importar"}
            </button>
    
          </div>
    
        </div>
    
      </div>
    )}

      {/* GRILLA DE PRODUCTOS (MISMA ESTRUCTURA) */}
      <div className="products-grid">
        {processedProducts.map((product) => (
          <div key={product.id} className="product-card">
            <div className="product-image-wrapper">
              <img src={product.image_url || "/product-placeholder.png"} alt={product.name} />
            </div>
            <div className="product-body">
              <h3 className="product-title">{product.name}</h3>
              <p className="product-description">Cod: {product.code}</p>
              <div className="product-price">
                ${Number(product.default_variant?.price ?? 0).toFixed(2)}
              </div>
              <button 
                className="add-cart-btn" 
                onClick={() => navigate(`/admin/products/${product.id}`)}
              >
                Editar Producto
              </button>
            </div>
          </div>
        ))}
      </div>
        {/* --- PAGINACIÓN --- */}
        {totalPages > 1 && (
          <div className="pagination">
            <button 
              onClick={() => setPage(p => Math.max(1, p - 1))} 
              disabled={page === 1}
            >
              ←
            </button>
        
            {[...Array(totalPages)].map((_, i) => {
              const pageNum = i + 1;
              // Mostrar solo un rango de páginas para no saturar si hay muchas
              if (pageNum >= page - 2 && pageNum <= page + 2) {
                return (
                  <button
                    key={pageNum}
                    onClick={() => setPage(pageNum)}
                    className={page === pageNum ? "active-page" : ""}
                  >
                    {pageNum}
                  </button>
                );
              }
              return null;
            })}
        
            <button 
              onClick={() => setPage(p => Math.min(totalPages, p + 1))} 
              disabled={page === totalPages}
            >
              →
            </button>
          </div>
        )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}