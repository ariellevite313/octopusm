import { redirect } from "next/navigation";
import { requireAdmin } from "@/services/admin-service";

/** À appeler en tête de chaque page /admin : sans rôle admin, retour à l'accueil. */
export async function guardAdminPage() {
  if (!(await requireAdmin())) redirect("/");
}
