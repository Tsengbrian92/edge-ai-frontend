"""Release checks: malformed input, storage denial, recovery and BFF boundaries."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
OUT=Path('/home/tseng/code/uav_gateway_dds_ws/reports/frontend-ground')
checks=[]
with sync_playwright() as p:
 browser=p.chromium.launch()
 context=browser.new_context()
 errors=[]
 page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("Storage.prototype.setItem=function(){throw new Error('storage denied')}; Storage.prototype.getItem=function(){throw new Error('storage denied')};")
 sockets=[]
 page.route_web_socket('ws://**/api/events',lambda ws:sockets.append(ws))
 page.goto('http://127.0.0.1:13111')
 expect(page.locator('.uav-choice')).to_have_count(2)
 page.locator('.uav-choice').nth(1).click()
 expect(page.locator('.target-summary h3')).to_have_text('UAV 02')
 for ws in sockets:
  for payload in [{'type':'initial_state','uavs':[None]}, {'type':'telemetry','snapshot':None}, {'type':'command','command':{}}, {'type':'initial_state','uavs':[{'uav_id':'bad'}],'server_session':'bad'}]:ws.send(json.dumps(payload))
 page.wait_for_timeout(500)
 expect(page.locator('.uav-choice')).to_have_count(2)
 assert not errors,errors
 checks.append('Storage denied and malformed WebSocket envelopes do not crash or replace fleet')
 api=context.request
 url='http://127.0.0.1:13111/api/ground/'
 assert api.get(url+'not-allowed').status==404
 assert api.post(url+'api/uavs/uav1/mode',headers={'Origin':'http://untrusted.invalid'},data={'mode':'LOITER'}).status==403
 assert api.post(url+'api/uavs/uav1/mode',data='x'*(1024*1024+1)).status==413
 response=api.get('http://127.0.0.1:13111')
 assert response.headers['x-frame-options']=='DENY'
 assert response.headers['x-content-type-options']=='nosniff'
 checks.append('Proxy rejects unsupported routes, cross-origin writes, oversized body; security headers present')
 # Simulate Ground outage, then restore actual HTTP while retaining target.
 page.route('**/api/ground/**',lambda r:r.fulfill(status=503,json={'error':'test outage'}))
 expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_disabled(timeout=20000)
 page.unroute('**/api/ground/**')
 expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_enabled(timeout=20000)
 expect(page.locator('.target-summary h3')).to_have_text('UAV 02')
 checks.append('HTTP outage recovery restores valid controls without changing selected UAV')
 assert not errors,errors
 (OUT/'browser-release.json').write_text(json.dumps({'checks':checks,'errors':errors},ensure_ascii=False,indent=2))
 for c in checks:print('PASS',c)
 browser.close()
