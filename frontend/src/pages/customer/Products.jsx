import { useNavigate, useParams } from "react-router-dom";
import { useEffect, useState, useRef } from "react";
import {
  getProducts,
  getAllProducts,
} from "../../services/productService";
import { generateCatalogPdf } from "../../utils/catalogPdf";
import { getCompany } from "../../services/companyService";
import { addToCart } from "../../services/cartService";
import { useCart } from "../../context/CartContext";
import "./Products.css";

export default function Products() {
  const navigate = useNavigate();
  const { id: companyId } = useParams();
  const { refreshCart } = useCart();

  const [products, setProducts] = useState([]);
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState("");
  const [searching, setSearching] = useState(false);
  const isFirstLoad = useRef(true);
  const [quantities, setQuantities] = useState({});

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [sortBy, setSortBy] = useState("default");
  const [downloadingCatalog, setDownloadingCatalog] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [companyId, search]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setSearchQuery(search);
    }, 800);
  
    return () => clearTimeout(timeout);
  }, [search]);

  function isExternalCatalog(company) {
    return (
      company?.promotion_enabled &&
      /^https?:\/\//i.test(
        (company?.promotion_description || "").trim()
      )
    );
  }

  useEffect(() => {
    if (!companyId) {
      setCompany(null);
      return;
    }

    async function loadCompany() {
      try {
        const response = await getCompany(companyId);
        setCompany(response.data);
      } catch (err) {
        console.error("Error cargando empresa:", err);
        setCompany(null);
      }
    }

    loadCompany();
  }, [companyId]);

  useEffect(() => {
    if (!companyId || !company) {
      return;
    }
  
    if (isExternalCatalog(company)) {
      setProducts([]);
      setTotalPages(1);
      setLoading(false);
      setSearching(false);
      isFirstLoad.current = false;
      return;
    }
  
    async function loadProducts() {
      try {
        if (isFirstLoad.current) {
          setLoading(true);
        } else {
          setSearching(true);
        }
  
        const response = await getProducts(companyId, page, 20, searchQuery);
  
        const payload = response.data;
  
        console.log("DEBUG getProducts response:", response.data);
  
        setProducts(payload.items || []);
        setTotalPages(payload.total_pages || 1);
  
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
        setSearching(false);
        isFirstLoad.current = false;
      }
    }
  
    loadProducts();
  
  }, [companyId, company, page, searchQuery]);

  async function handleAddToCart(product) {
    try {
      const quantity = quantities[product.id] || 1;
  
      await addToCart({
        productId: product.id,
        companyId,
        quantity,
        selectedOptions: {}
      });
  
      await refreshCart();
  
      setToast("✓ Producto agregado al carrito");
  
      setTimeout(() => setToast(""), 2500);
  
    } catch (err) {
      console.error(err);
  
      setToast("✗ Error al agregar producto");
  
      setTimeout(() => setToast(""), 2500);
    }
  }

  function handleQuantityChange(productId, value) {
    const quantity = Math.max(1, Number(value) || 1);
  
    setQuantities((prev) => ({
      ...prev,
      [productId]: quantity,
    }));
  }

  async function handleDownloadCatalog() {
    try {
      setDownloadingCatalog(true);
  
      const allProducts = await getAllProducts(companyId);
  
      if (allProducts.length === 0) {
        setToast("El catálogo no contiene productos.");
        return;
      }
  
      await generateCatalogPdf(company?.name, allProducts);
  
    } catch (error) {
      console.error("Error generando catálogo PDF:", error);
      setToast(error.message || "No se pudo generar el catálogo PDF.");
    } finally {
      setDownloadingCatalog(false);
      setTimeout(() => setToast(""), 4000);
    }
  }

  let processedProducts = [...products];

  if (sortBy === "alpha-asc") {
    processedProducts.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  } else if (sortBy === "alpha-desc") {
    processedProducts.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
  } else if (sortBy === "price-asc") {
    processedProducts.sort((a, b) => (a.default_variant?.price ?? 0) - (b.default_variant?.price ?? 0));
  } else if (sortBy === "price-desc") {
    processedProducts.sort((a, b) => (b.default_variant?.price ?? 0) - (a.default_variant?.price ?? 0));
  }

  const pages = [];
  const startPage = Math.max(1, page - 2);
  const endPage = Math.min(totalPages, page + 2);
  for (let i = startPage; i <= endPage; i++) {
    pages.push(i);
  }

  if (loading && isFirstLoad.current) {
    return <p className="catalog-loading">Cargando productos...</p>;
  }

  return (
    
    <div className="catalog-wrapper">
      <div className="catalog-header">
        <h1>Catálogo de Productos</h1>
      </div>

      {company?.promotion_enabled && (
        <div className="company-promotion">
          <h2>{company.promotion_title}</h2>
      
          {company.promotion_description && (
            isExternalCatalog(company) ? (
              <a
                href={company.promotion_description.trim()}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ir al link de la empresa
              </a>
            ) : (
              <p>{company.promotion_description}</p>
            )
          )}
        </div>
      )}

      <div className="catalog-toolbar">
        <div className="toolbar-search">
          <input
            className="catalog-search"
            placeholder="Buscar por nombre o código..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="toolbar-filters">
          <div className="filter-group">
            <label>Ordenar por:</label>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="default">Relevancia / Código</option>
              <option value="alpha-asc">Nombre (A - Z)</option>
              <option value="alpha-desc">Nombre (Z - A)</option>
              <option value="price-asc">Precio (Menor a Mayor)</option>
              <option value="price-desc">Precio (Mayor a Menor)</option>
            </select>
          </div>

          {!isExternalCatalog(company) && (
            <button
              type="button"
              className="download-catalog-btn"
              onClick={handleDownloadCatalog}
              disabled={downloadingCatalog}
            >
              {downloadingCatalog
                ? "Generando PDF..."
                : "Descargar catálogo PDF"}
            </button>
          )}
        </div>
      </div>

      {searching && (
        <div style={{ textAlign: "center", padding: "12px", color: "#666", fontSize: "14px" }}>
          Buscando productos...
        </div>
      )}

      <p className="catalog-count">
        Mostrando <strong>{processedProducts.length}</strong> productos
      </p>

      <div className="products-grid">
        {processedProducts.length > 0 ? (
          processedProducts.map((product) => (
            <div
              key={product.id}
              className="product-card"
              onClick={() => navigate(`/product/${product.id}`)}
            >
              <div className="product-image-wrapper">
                <img
                  src={product.image_url || "/product-placeholder.png"}
                  alt={product.name}
                  className="product-image"
                />
              </div>
              <div className="product-body">
                <h3 className="product-title">{product.name}</h3>
                <p className="product-description">
                  Cod: {product.code}
                  {product.description && ` - ${product.description}`}
                </p>
                <div className="product-price-label">Precio unitario</div>
                <div className="product-price">
                  ${Number(product.default_variant?.price ?? 0).toLocaleString("es-AR", {
                    minimumFractionDigits: 2,
                  })}
                </div>
                {product.has_variants ? (
                  <button
                    className="add-cart-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/product/${product.id}`);
                    }}
                  >
                    Elegir opciones
                  </button>
                ) : (
                  <div
                    className="product-cart-controls"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="quantity-control">
                      <button
                        type="button"
                        onClick={() =>
                          handleQuantityChange(
                            product.id,
                            (quantities[product.id] || 1) - 1
                          )
                        }
                      >
                        −
                      </button>
                
                      <input
                        type="number"
                        min="1"
                        value={quantities[product.id] || 1}
                        onChange={(e) =>
                          handleQuantityChange(product.id, e.target.value)
                        }
                      />
                
                      <button
                        type="button"
                        onClick={() =>
                          handleQuantityChange(
                            product.id,
                            (quantities[product.id] || 1) + 1
                          )
                        }
                      >
                        +
                      </button>
                    </div>
                
                    <button
                      className="add-cart-btn"
                      onClick={() => handleAddToCart(product)}
                    >
                      Agregar al carrito
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        ) : (
          <p className="no-products">No se encontraron productos.</p>
        )}
      </div>

      <div className="pagination">
        <button onClick={() => setPage(page - 1)} disabled={page === 1}>
          ←
        </button>

        {startPage > 1 && (
          <>
            <button onClick={() => setPage(1)}>1</button>
            {startPage > 2 && <span>...</span>}
          </>
        )}

        {pages.map((number) => (
          <button
            key={number}
            onClick={() => setPage(number)}
            className={page === number ? "active-page" : ""}
          >
            {number}
          </button>
        ))}

        {endPage < totalPages && (
          <>
            {endPage < totalPages - 1 && <span>...</span>}
            <button onClick={() => setPage(totalPages)}>{totalPages}</button>
          </>
        )}

        <button onClick={() => setPage(page + 1)} disabled={page === totalPages}>
          →
        </button>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}