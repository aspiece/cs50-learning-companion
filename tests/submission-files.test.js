'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const {list,get,submissionPath}=require('../src/core');
const manifest=require('../content/submission-manifest.json').problems;
const wrap=path.join(__dirname,'../src/clean-cs50-command.sh');
const note='SYNTHETIC PRIVATE CONTENT';
function frame(slug, fn){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gci-cs50-fixture-'));
 try{
  const dir=path.join(temp,slug),bin=path.join(temp,'bin');
  fs.mkdirSync(dir);fs.mkdirSync(bin);
  const marker=path.join(temp,'called');
  for(const command of ['check50','submit50']){
   const executable=path.join(bin,command);
   fs.writeFileSync(executable,'#!/usr/bin/env python3\nimport os,sys,json,pathlib\np=pathlib.Path.cwd()\nfiles={f.name:f.read_bytes().hex() for f in p.iterdir()}\nwith open(os.environ["MOCK_RECEIPT"],"w") as f:json.dump({"slug":sys.argv[1],"files":files},f)\n');
   fs.chmodSync(executable,0o755);
  }
  const write=(name,contents=note)=>fs.writeFileSync(path.join(dir,name),contents);
  const run=(command,problem,workingDir=dir)=>{
   fs.rmSync(marker,{force:true});
   const result=cp.spawnSync('bash',[wrap,command,problem],{
    cwd:workingDir, env:{...process.env, PWD:workingDir, MOCK_RECEIPT:marker, PATH:bin+path.delimiter+process.env.PATH},encoding:'utf8'
   });
   return {...result,receipt:fs.existsSync(marker)?JSON.parse(fs.readFileSync(marker,'utf8')):null};
  };
  fn({dir,temp,write,run});
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
function expectStopped(result){
 assert.equal(result.status,2,result.stderr+'\n'+result.stdout);
 assert.equal(result.receipt,null);
 assert.doesNotMatch(result.stdout+'\n'+result.stderr,/SYNTHETIC PRIVATE CONTENT/);
}
test('reviewed official manifest covers exact 41 catalog entries independently',()=>{
 const assignments=list();
 assert.equal(assignments.length,41);
 assert.deepEqual(Object.keys(manifest).sort(),assignments.map(submissionPath).sort());
 for(const item of assignments){
  const a=get(item.id);
  const expected=Object.keys(a.files).filter(name=>name.endsWith('.py') && !(a.set===5 && name===a.sourceFile));
  const plan=manifest[submissionPath(a)];
  assert.deepEqual([...plan.required].sort(),expected.sort(),a.slug);
  assert.match(plan.evidence_blob,/^[0-9a-f]{40}$/);
  assert.equal(plan.official_problem,a.url);
  if(a.set===5)assert.ok(plan.local_only.includes(a.sourceFile));
 }
});
for(const a of list()){
 test('strict offline check/submit + source bytes: '+a.slug,()=>{
  const problem=submissionPath(a),plan=manifest[problem];
  frame(a.slug,({dir,write,run})=>{
   const expected={};
   for(const filename of plan.required){
    const body='fixture '+filename+'\n';
    write(filename,body);expected[filename]=Buffer.from(body).toString('hex');
   }
   for(const filename of [...plan.local_only,'README.md','README.backup-1.md','LEARNING_JOURNAL.md'])write(filename);
   fs.mkdirSync(path.join(dir,'__pycache__'));
   write('__pycache__/cache.pyc');
   for(const command of ['check50','submit50']){
    const result=run(command,problem);
    assert.equal(result.status,0,result.stderr+'\n'+result.stdout);
    assert.deepEqual(result.receipt,{slug:problem,files:expected});
    assert.match(result.stdout,/Reviewed required file manifest/);
    for(const [filename,hex] of Object.entries(expected))assert.equal(fs.readFileSync(path.join(dir,filename)).toString('hex'),hex);
    assert.equal(fs.readFileSync(path.join(dir,'LEARNING_JOURNAL.md'),'utf8'),note);
   }
  });
 });
}
test('unexpected private file or nested directory stops both official commands; no secret contents',()=>{
 frame('indoor',({dir,write,run})=>{
  write('indoor.py','fixture');
  for(const name of ['.env','notes.txt','required.csv','unrelated.py']){
   write(name);
   for(const command of ['check50','submit50'])expectStopped(run(command,'cs50/problems/2022/python/indoor'));
   assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),note);
   fs.unlinkSync(path.join(dir,name));
  }
  fs.mkdirSync(path.join(dir,'nested'));
  write('nested/secret.txt');
  for(const command of ['check50','submit50'])expectStopped(run(command,'cs50/problems/2022/python/indoor'));
  assert.equal(fs.readFileSync(path.join(dir,'nested/secret.txt'),'utf8'),note);
 });
});
test('required and omitted symlinks and hardlinks, missing peer file, invalid path all stop',()=>{
 frame('working',({dir,temp,write,run})=>{
  const problem='cs50/problems/2022/python/working';
  const outside=path.join(temp,'outside.txt');fs.writeFileSync(outside,note);
  write('working.py','fixture');
  for(const command of ['check50','submit50'])expectStopped(run(command,problem));
  for(const create of [fs.symlinkSync,fs.linkSync]){
   const peer=path.join(dir,'test_working.py');create(outside,peer);
   for(const command of ['check50','submit50'])expectStopped(run(command,problem));
   fs.unlinkSync(peer);
  }
  write('test_working.py','fixture test');
  fs.symlinkSync(outside,path.join(dir,'README.md'));
  for(const command of ['check50','submit50'])expectStopped(run(command,problem));
  assert.equal(fs.readFileSync(outside,'utf8'),note);
  fs.unlinkSync(path.join(dir,'README.md'));
  expectStopped(run('check50','cs50/problems/2022/python/unknown'));
  expectStopped(run('check50','cs50/problems/2022/python/../working'));
  expectStopped(run('check50','cs50/problems/2022/python/indoor'));
  const alias=path.join(temp,'alias');fs.symlinkSync(dir,alias);
  expectStopped(run('check50',problem,alias));
 });
});
