import crypto from "node:crypto";
const secret="test_secret_123";
const params={shop:"dev-1-2n5bi.ezizy.com",store_id:"126",timestamp:String(Math.floor(Date.now()/1000))};
const msg=Object.keys(params).sort().map(k=>encodeURIComponent(k)+"="+encodeURIComponent(params[k])).join("&");
params.hmac=crypto.createHmac("sha256",secret).update(msg).digest("hex");
const qs=new URLSearchParams(params).toString();
const base="http://localhost:3199";
async function main(){
  const h = await fetch(base+"/healthz").then(r=>r.json());
  const launch = await fetch(base+"/launch?"+qs,{redirect:"manual"});
  const orders = await fetch(base+"/api/orders?"+qs).then(r=>r.json());
  // webhook test
  const body = JSON.stringify({event:"order.created",store_id:126,shop:"dev-1-2n5bi.ezizy.com",occurred_at:new Date().toISOString(),data:{id:1,invoice_no:"1001"}});
  const whHmac=crypto.createHmac("sha256",secret).update(body).digest("hex");
  const wh = await fetch(base+"/webhooks/ezizy",{method:"POST",headers:{"Content-Type":"application/json","x-ezizy-hmac-sha256":whHmac,"x-ezizy-topic":"order.created","x-ezizy-shop-domain":"dev-1-2n5bi.ezizy.com"},body}).then(r=>r.json());
  const alerts = await fetch(base+"/api/alerts?"+qs).then(r=>r.json());
  console.log(JSON.stringify({h,launchStatus:launch.status,launchLoc:launch.headers.get("location"),orders,wh,alertsCount:alerts.alerts?.length,alertEvent:alerts.alerts?.[0]?.event}));
}
main().catch(e=>{console.error(e);process.exit(1)});
