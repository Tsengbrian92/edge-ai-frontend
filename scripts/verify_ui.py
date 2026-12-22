import json,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
OUT=Path('/home/tseng/code/uav_gateway_dds_ws/reports/frontend-ground');OUT.mkdir(exist_ok=True)
checks=[];errors=[]
def passed(name):checks.append({'test':name,'result':'PASS'});print('PASS',name,flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 context=browser.new_context(viewport={'width':1536,'height':1100})
 page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 writes=[]
 page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/ground/' in r.url else None)
 try:
  page.goto('http://127.0.0.1:13111',wait_until='domcontentloaded')
  expect(page.locator('.uav-choice')).to_have_count(2,timeout=30000)
  expect(page.locator('.action-main').filter(has_text='定點懸停')).to_be_enabled(timeout=15000)
  page.wait_for_timeout(1000)
  assert not errors,errors
  passed('Initial render without hydration/JS exceptions; two UAVs from actual Ground API')
  page.locator('.uav-choice').nth(1).click()
  expect(page.locator('.target-summary h3')).to_have_text('UAV 02')
  page.get_by_role('button',name='引導模式 GUIDED').click()
  dialog=page.get_by_role('dialog')
  expect(dialog.locator('.confirm-target strong')).to_have_text('UAV 02')
  page.get_by_role('button',name='確認送至 UAV 02').click()
  expect(page.locator('.command-list')).to_contain_text('已完成',timeout=20000)
  actual=page.request.get('http://127.0.0.1:3400/api/uavs').json()['uavs']
  assert actual[0]['telemetry']['data']['mode']=='STABILIZE',actual
  assert actual[1]['telemetry']['data']['mode']=='GUIDED',actual
  assert writes and all('/uav2/' in url for url in writes),writes
  passed('Selected UAV02 confirmation and real HTTP→Ground→DDS→Gateway command; UAV01 unchanged')
  page.get_by_role('button',name='定點懸停 LOITER').click()
  before=len(writes)
  page.get_by_role('button',name='取消',exact=True).click()
  page.wait_for_timeout(300)
  assert len(writes)==before
  passed('Cancel confirmation sends no control request')
  page.screenshot(path=str(OUT/'desktop.png'),full_page=True)
  page.get_by_role('link',name='Mission 任務規劃').click()
  expect(page.get_by_role('button',name='在地圖上新增航點')).to_be_visible(timeout=15000)
  page.locator('.uav-choice').nth(0).click()
  page.get_by_role('button',name='在地圖上新增航點').click()
  page.locator('.fleet-map').click(position={'x':270,'y':230})
  expect(page.locator('.waypoint')).to_have_count(1)
  page.locator('.uav-choice').nth(1).click()
  expect(page.locator('.waypoint')).to_have_count(0)
  page.locator('.uav-choice').nth(0).click()
  expect(page.locator('.waypoint')).to_have_count(1)
  page.reload(wait_until='domcontentloaded')
  expect(page.locator('.waypoint')).to_have_count(1,timeout=15000)
  passed('Mission drafts isolated per UAV and retained after reload')
  page.screenshot(path=str(OUT/'mission.png'),full_page=True)
  page.get_by_role('button',name='上傳至 UAV 01').click()
  expect(page.get_by_role('dialog').locator('.confirm-target strong')).to_have_text('UAV 01')
  page.get_by_role('button',name='取消',exact=True).click()
  passed('Mission upload confirmation pins the explicit UAV target')
  page.get_by_role('button',name='上傳至 UAV 01').click()
  page.get_by_role('button',name='確認送至 UAV 01').click()
  expect(page.locator('.notice')).to_contain_text('已完成',timeout=20000)
  m1=page.request.get('http://127.0.0.1:3400/api/uavs/uav1/mission').json()
  m2=page.request.get('http://127.0.0.1:3400/api/uavs/uav2/mission').json()
  assert len(m1['data']['waypoints'])==1 and len(m2['data']['waypoints'])==0
  assert page.request.get('http://127.0.0.1:3400/api/uavs/uav1/telemetry').json()['data']['mode']=='STABILIZE'
  passed('Actual mission upload round trip to UAV01 only; no automatic AUTO/start')

  page.get_by_role('link',name='Flight Logs 操作紀錄').click()
  expect(page.get_by_role('button',name='全部機體',exact=True)).to_be_visible()
  page.get_by_role('button',name='全部機體',exact=True).click()
  expect(page.locator('.command-list')).to_contain_text('UAV 02',timeout=10000)
  page.screenshot(path=str(OUT/'logs.png'),full_page=True)
  passed('Command logs show target identity and support fleet/selected filter')
  with page.expect_download() as exported:
   page.get_by_role('button',name='匯出操作紀錄').click()
  assert exported.value.suggested_filename=='sar-commands.csv'
  passed('CSV export available for the selected log filter')

  page.get_by_role('link',name='Settings 系統設定').click()
  expect(page.locator('.settings-body')).to_contain_text('Ground 已開啟控制')
  page.get_by_role('link',name='Camera 即時影像').click()
  expect(page.get_by_text('多機影像尚未接入',exact=True)).to_be_visible()
  passed('Settings reflects backend control permission; unavailable camera is explicitly labeled')
  mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  mp=mobile.new_page();mp.on('pageerror',lambda e:errors.append(str(e)))
  mp.goto('http://127.0.0.1:13111',wait_until='domcontentloaded')
  expect(mp.locator('.uav-choice')).to_have_count(2,timeout=20000)
  mp.wait_for_timeout(1000)
  assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth'),mp.evaluate('document.documentElement.scrollWidth')
  assert mp.locator('.fleet-main').evaluate('(el)=>el.scrollWidth<=el.clientWidth')
  mp.screenshot(path=str(OUT/'mobile.png'),full_page=True)
  passed('390px touch layout: no horizontal overflow, navigation and target selectors available')
  assert not errors,errors
  passed('All visited pages free of browser runtime errors')
 finally:
  (OUT/'browser-integration.json').write_text(json.dumps({'checks':checks,'errors':errors,'writes':writes},ensure_ascii=False,indent=2))
  browser.close()
