import copy,json
from datetime import datetime,timezone
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
OUT=Path('/home/tseng/code/uav_gateway_dds_ws/reports/frontend-ground')
checks=[];errors=[]
def passed(name):checks.append({'test':name,'result':'PASS'});print('PASS',name,flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 context=browser.new_context(viewport={'width':1440,'height':1050})
 api=context.request
 seed=api.get('http://127.0.0.1:3400/api/uavs').json()
 for mode in ('stale','readonly','unknown','offline'):
  page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.route_web_socket('ws://**/api/events',lambda ws:ws.close())
  flag={'offline':False}
  fleet=copy.deepcopy(seed)
  if mode=='stale':fleet['uavs'][1]['telemetry'].update(state='stale',age_s=25)
  job={'id':'11111111-2222-3333-4444-555555555555','uav_id':'uav2','route':'infer','state':'UNKNOWN','body':{'ApplyTool':{'category':'drone','tool_name':'loiter'}},'created_at':datetime.now(timezone.utc).isoformat(),'updated_at':datetime.now(timezone.utc).isoformat(),'error':'response_timeout'}
  def handler(route):
   url=route.request.url.split('?')[0]
   if flag['offline']:
    route.fulfill(status=503,json={'error':'Ground Server 暫時無法連線'});return
   if url.endswith('/api/uavs'):data=fleet
   elif url.endswith('/health'):data={'status':'ok','server_session':'browser-fixture','control_enabled':mode!='readonly'}
   elif url.endswith('/api/commands'):data={'commands':[job] if mode=='unknown' else []}
   elif '/api/uavs/' in url:data={'state':'no_data','data':None,'age_s':None}
   else:data={'events':[]}
   route.fulfill(json=data)
  page.route('**/api/ground/**',handler)
  page.goto('http://127.0.0.1:13111',wait_until='domcontentloaded')
  expect(page.locator('.uav-choice')).to_have_count(2,timeout=20000)
  if mode=='stale':
   page.locator('.uav-choice').nth(1).click()
   expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_disabled()
   expect(page.locator('.uav-choice').nth(1)).to_contain_text('資料過期')
   expect(page.locator('.panel-caption')).to_contain_text('最後已知資料')
   page.screenshot(path=str(OUT/'stale.png'),full_page=True)
   page.locator('.uav-choice').nth(0).click()
   expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_enabled()
   passed('Stale UAV02 disabled with last-known labeling; healthy UAV01 still controllable')
  elif mode=='readonly':
   expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_disabled()
   expect(page.locator('.control-note')).to_contain_text('唯讀模式')
   passed('Backend read-only permission disables controls before submission')
  elif mode=='unknown':
   expect(page.locator('.attention-body')).to_contain_text('操作結果待確認')
   page.locator('.uav-choice').nth(1).click()
   expect(page.locator('.unknown-banner')).to_be_visible()
   expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_disabled()
   page.get_by_role('button',name='查看並記錄查驗').click()
   expect(page.get_by_role('button',name='儲存 UAV 02 查驗紀錄')).to_be_disabled()
   expect(page.get_by_role('dialog')).to_contain_text('不會重送命令')
   page.screenshot(path=str(OUT/'unknown.png'),full_page=True)
   page.keyboard.press('Escape')
   expect(page.get_by_role('dialog')).to_have_count(0)
   passed('UNKNOWN alerts across fleet, blocks target, requires manual note and supports Escape')
  else:
   page.locator('.uav-choice').nth(1).click()
   flag['offline']=True
   expect(page.locator('.connection-banner')).to_contain_text('Ground 連線中斷',timeout=10000)
   expect(page.get_by_role('button',name='定點懸停 LOITER')).to_be_disabled()
   expect(page.locator('.target-summary h3')).to_have_text('UAV 02')
   expect(page.locator('.uav-choice')).to_have_count(2)
   page.screenshot(path=str(OUT/'ground-offline.png'),full_page=True)
   passed('Ground loss retains both last-known UAVs and selection, disables all control')
  page.close()
 assert not errors,errors
 (OUT/'browser-states.json').write_text(json.dumps({'checks':checks,'errors':errors},ensure_ascii=False,indent=2))
 browser.close()
