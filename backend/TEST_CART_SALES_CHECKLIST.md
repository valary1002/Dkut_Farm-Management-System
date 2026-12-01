# Cart and confirmed-sales verification

## Backend

1. Start the backend and verify `GET /api/health`.
2. Log in as a customer and use the JWT for `/api/cart`.
3. Create a cart with:
   - `POST /api/cart/items` containing a valid produce id and quantity.
4. Fetch it with `GET /api/cart`.
5. Checkout with:
   - `POST /api/orders/checkout`
   - Include `deliveryAddress`, `phoneNumber`, and `paymentMethod`.
6. Record the returned `orderId` and `totalAmount`.
7. Complete the Daraja sandbox prompt, or POST a valid success callback to `/api/payments/mpesa/callback`.
8. Fetch `GET /api/reports/dashboard`.
9. Verify the callback automatically changes the order to `CONFIRMED`, sets `paymentStatus` to `PAID`, and increases `totalSales` by exactly the order's `totalAmount`.
10. Repeat the callback and verify the status history and sales total are not duplicated.
11. As Admin or Farm Staff, transition the paid order using `PATCH /api/orders/<orderId>/delivery` with `{"status":"OUT_FOR_DELIVERY"}`, then with `{"status":"DELIVERED"}`.
12. For a `CASH_ON_DELIVERY` order, include `"cashCollected":true` when marking it delivered; sales count only from that delivery step.

## UI

1. Add one or more produce cards to the cart.
2. Confirm the header badge count updates.
3. Open `/app/cart`, change quantities, and remove items.
4. Checkout and verify the cart clears and the order appears in `/app/orders`.
5. Verify the order becomes paid and confirmed without an admin confirmation.
6. Use the delivery actions in `/app/orders` to mark it out for delivery and delivered.
7. Verify Total Sales, Recent Orders, payment badges and delivery status refresh without a manual page refresh.
