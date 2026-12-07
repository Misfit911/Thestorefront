ALTER TABLE "product_departments" DROP CONSTRAINT IF EXISTS "product_departments_product_id_department_pk";
ALTER TABLE "product_departments" ADD CONSTRAINT "product_departments_product_id_department_category_pk" PRIMARY KEY ("product_id", "department", "category");
