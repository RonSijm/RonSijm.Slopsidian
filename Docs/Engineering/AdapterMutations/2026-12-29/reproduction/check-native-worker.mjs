import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {startHost,root} from '../../tests/host.mjs';
const host=await startHost();let result;
for(const path of ['/app.css','/api/health']){const r=await host.request(path);console.log(JSON.stringify({path,status:r.status,type:r.headers.get('Content-Type'),length:(await r.text()).length}));}
try{const response=await host.request('/service-worker.js'),text=await response.text();console.log(JSON.stringify({status:response.status,headers:[...response.headers],length:text.length,bodyPrefix:text.slice(0,160)}));assert.equal(response.status,200);assert.match(response.headers.get('Content-Type'),/javascript/);assert.equal(text,(await readFile(new URL('../../src/RonSijm.Slopsidian.Web/wwwroot/service-worker.js',import.meta.url),'utf8')));result={status:'passed',httpStatus:response.status,contentType:response.headers.get('Content-Type'),sameExactWorkerSource:true};}finally{await host.stop();}
await writeFile(new URL('./native-worker-http.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
