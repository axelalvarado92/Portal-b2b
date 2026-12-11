import { useEffect, useState } from "react";
import { getCompanies } from "../../services/adminCompanyService";
import { useNavigate } from "react-router-dom";
import "./Companies.css";

export default function Companies() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  // Función reutilizable para cargar datos sin recargar la página completa
  async function loadCompanies() {
    try {
      setLoading(true);
      const response = await getCompanies();
      setCompanies(response.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadCompanies);
  }, []);

  const filteredCompanies = companies.filter((company) => {
    const companyName = (company.name || "").toLowerCase();
    const businessName = (company.business_name || "").toLowerCase();
    const searchWord = search.toLowerCase();
    return companyName.includes(searchWord) || businessName.includes(searchWord);
  });

  if (loading) {
    return <p style={{ padding: "20px" }}>Cargando empresas...</p>;
  }

  return (
    <div className="admin-companies-page" style={{ padding: "20px" }}>
      {/* 🛠️ HEADER OPTIMIZADO Y ALINEADO */}
      <div className="companies-header">

        <h1>Proveedores</h1>
      
        <div className="companies-header-actions">
      
          <input
            className="companies-search"
            placeholder="Buscar empresa por nombre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
      
          <button
            className="snb-btn"
            onClick={() => navigate("/admin/companies/new")}
          >
            + Nueva Empresa
          </button>
      
        </div>
      
      </div>

      {/* CARDS DE EMPRESAS */}
      <div className="companies-grid">
      
        {filteredCompanies.map((company) => (
      
          <div
            key={company.id}
            className="company-card"
            onClick={() =>
              navigate(`/admin/companies/${company.id}`)
            }
          >
      
            <div className="company-logo-wrapper">
              <img
                src={company.logo_url || "/logo-placeholder.png"}
                alt={company.name}
                className="company-logo"
              />
            </div>
      
            <div className="company-body">
              <h3 className="company-name">
                {company.name}
              </h3>
      
              <p className="company-description">
                {company.description || company.nombre_fantasia || "-"}
              </p>
            </div>
      
          </div>
      
        ))}
      
      </div>
    </div>
  );
}
