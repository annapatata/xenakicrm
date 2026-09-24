import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { getProductCategories } from "@/lib/products";
import { createProduct } from "../actions";
import { ProductForm } from "../product-form";

export default async function NewProductPage() {
  await requireUser();
  const categories = await getProductCategories();
  return (
    <div>
      <PageHeader title="Νέο προϊόν" back={{ href: "/products", label: "Προϊόντα" }} />
      <ProductForm action={createProduct} categories={categories} submitLabel="Δημιουργία" />
    </div>
  );
}
