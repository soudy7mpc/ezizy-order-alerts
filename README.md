# Ezizy Order Alerts

تطبيق تنبيهات الطلبات لتجار Ezizy. يعرض أحدث الطلبات والتنبيهات المستلمة عبر webhooks.

## التشغيل
1. انسخ .env.example إلى .env وضع EZIZY_APP_SECRET.
2. 
pm install
3. 
pm start

## Endpoints
- GET /launch - يتحقق من توقيع الإطلاق ويعيد التوجيه للواجهة.
- GET /api/orders - يجلب الطلبات من Ezizy App Bridge (يتطلب launch params موقعة).
- GET /api/alerts - يعرض تنبيهات webhook المخزنة.
- POST /webhooks/ezizy - يستقبل webhooks موقعة من Ezizy.
