import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {InputStore,parse,sha,validateRootEvidence,within} from './root-evidence-lib.mjs';
const root=resolve(import.meta.dirname,'../..'),file=process.argv[2],name=process.argv[3];assert.match(name,/^[a-z0-9-]+$/);const configPath=within(root,file),bytes=await readFile(configPath.absolute),config=parse(bytes),store=new InputStore(root,{externalLogs:config.externalLogs}),result=await validateRootEvidence(root,config,store);
const report={status:'verified-before-tracker-disposition',config:configPath.name,configSha256:sha(bytes),validation:result,bindings:store.lists(),scope:'Full read-only verification of accepted source/build/test/runtime/images/contracts and prior receipts before closing any ticket. No Docs, collector, host, source or tracker mutations.'};
await writeFile(join(import.meta.dirname,name+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,source:result.source.fingerprint,distinctTests:result.gates.distinctDefaultAndGithub,cohorts:result.cohorts.length,images:result.images.length,previousReceipts:result.git.priorReceipts.length}));
