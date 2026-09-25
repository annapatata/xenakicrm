import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { getProductCategories } from "@/lib/products";
import { updateProduct } from "../../actions";
import { ProductForm } from "../../product-form";

export default async function EditProductPage(props: PageProps<"/products/[id]/edit">) {
  await requireUser();
  const { id } = await props.params;
  const [product, categories] = await Promise.all([
    db.product.findUnique({ where: { id } }),
    getProductCategories(),
  ]);
  if (!product) notFound();

  return (
    <div>
      <PageHeader title={`Επεξεργασία: ${product.name}`} back={{ href: `/products/${id}`, label: product.name }} />
      <ProductForm
        action={updateProduct.bind(null, id)}
        product={product}
        categories={categories}
        submitLabel="Αποθήκευση"
      />
    </div>
  );
}
