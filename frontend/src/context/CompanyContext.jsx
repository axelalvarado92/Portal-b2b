import { useState, useEffect } from "react";
import { getCompanies } from "../services/companyService";
import { useAuth } from "./useAuth";
import { CompanyContext } from "./CompanyContextValue";

export function CompanyProvider({ children }) {
  const { token } = useAuth();

  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadCompanies() {
      if (!token) {
        setCompanies([]);
        setSelectedCompany(null);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        const response = await getCompanies();
        const companyList = response.data || [];

        setCompanies(companyList);

        if (companyList.length > 0) {
          setSelectedCompany(companyList[0]);
        } else {
          setSelectedCompany(null);
        }
      } catch (err) {
        console.error("COMPANY ERROR", err);
      } finally {
        setLoading(false);
      }
    }

    void Promise.resolve().then(loadCompanies);
  }, [token]);

  return (
    <CompanyContext.Provider
      value={{
        companies,
        selectedCompany,
        setSelectedCompany,
        loading,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
}