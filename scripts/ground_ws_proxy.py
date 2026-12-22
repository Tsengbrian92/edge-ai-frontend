"""Read-only local WSL preview relay for Windows localhost forwarding.
Only GET /api/events is exposed; commands still use the authenticated Next server.
"""
import argparse
import asyncio
from aiohttp import ClientSession,WSMsgType,web

async def events(request):
    async with ClientSession() as session:
        async with session.ws_connect('http://127.0.0.1:3400/api/events',heartbeat=20) as upstream:
            downstream=web.WebSocketResponse(heartbeat=20)
            await downstream.prepare(request)
            async def output():
                async for message in upstream:
                    if message.type==WSMsgType.TEXT:await downstream.send_str(message.data)
                    elif message.type==WSMsgType.BINARY:await downstream.send_bytes(message.data)
            async def input_watch():
                async for message in downstream:
                    if message.type in (WSMsgType.TEXT,WSMsgType.BINARY):
                        await downstream.send_json({'type':'error','error':'read_only_event_stream'})
            jobs=[asyncio.create_task(output()),asyncio.create_task(input_watch())]
            try:await asyncio.wait(jobs,return_when=asyncio.FIRST_COMPLETED)
            finally:
                for task in jobs:task.cancel()
                await asyncio.gather(*jobs,return_exceptions=True)
                await downstream.close()
            return downstream

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=3401)
    args=parser.parse_args()
    app=web.Application();app.router.add_get('/api/events',events)
    web.run_app(app,host='0.0.0.0',port=args.port,access_log=None)
