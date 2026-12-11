import { useContext } from "react";
import { CompanyContext } from "./CompanyContextValue";

export function useCompany() {
  return useContext(CompanyContext);
}