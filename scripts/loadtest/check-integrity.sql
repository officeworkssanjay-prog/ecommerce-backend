-- Data checks after the load test. Run against ecommerce_loadtest:
--   docker exec -i ecommerce_postgres psql -U postgres -d ecommerce_loadtest < scripts/loadtest/check-integrity.sql
-- Every "problem" count should be 0.

\echo '== Totals'
select (select count(*) from "User" where email like 'loadtest+%') as test_users,
       (select count(*) from "Order") as orders,
       (select count(*) from "OrderProduct") as order_lines,
       (select count(*) from "Product" where sku like 'LT-%') as test_products;

\echo '== 1. Subtotal differs from the sum of its lines'
select count(*) as problem from "Order" o
where o."subTotal" <> (select coalesce(sum((op."unitPrice" + op."variantTotal") * op.qty), 0) from "OrderProduct" op where op."orderId" = o.id);

\echo '== 2. Order total differs from subtotal + shipping + COD fee + gift wrap - discounts'
select count(*) as problem from "Order" o
where o.amount <> o."subTotal" + coalesce((o."shippingMethod"->>'cost')::numeric, 0) + o."codFee" + o."giftWrapFee"
                 - coalesce((o.coupon->>'calculatedDiscount')::numeric, 0) - o."prepaidDiscount";

\echo '== 3. productQty differs from the sum of line quantities'
select count(*) as problem from "Order" o
where o."productQty" <> (select coalesce(sum(op.qty), 0) from "OrderProduct" op where op."orderId" = o.id);

\echo '== 4. Orders with no lines'
select count(*) as problem from "Order" o where not exists (select 1 from "OrderProduct" op where op."orderId" = o.id);

\echo '== 5. Negative stock (products and size options)'
select (select count(*) from "Product" where qty < 0) as products_problem,
       (select count(*) from "ProductVariantItem" where stock < 0) as options_problem;

\echo '== 6. COD orders without a matching transaction'
select count(*) as problem from "Order" o
where o."paymentMethod" = 'COD' and not exists (select 1 from "Transaction" t where t."orderId" = o.id and t.amount = o.amount);

\echo '== 7. Duplicate invoice numbers'
select count(*) as problem from (select "invoiceId" from "Order" group by 1 having count(*) > 1) d;

\echo '== 8. Line prices differ from the product price at order time (offer price or price)'
select count(*) as lines_differing_from_current_price from "OrderProduct" op join "Product" p on p.id = op."productId"
where p.sku like 'LT-%' and op."unitPrice" <> coalesce(p."offerPrice", p.price);

\echo '== Orders by status / payment method'
select "orderStatus", "paymentMethod", count(*), sum(amount) as revenue from "Order" group by 1, 2 order by 3 desc;

\echo '== Top 10 products by units ordered'
select op."productName", sum(op.qty) as units from "OrderProduct" op group by 1 order by 2 desc limit 10;
