'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path').posix;
const {list,get,guideForCodespace,isGeneratedGuide}=require('../src/core');
const {openPracticeExample}=require('../src/practice-example');
const examples=require('../content/practice-examples.json');
test('every generated README contains its own runnable example and remains hash-verified',()=>{
 assert.equal(Object.keys(examples).length,41);
 for(const item of list()){
  const a=get(item.id),e=examples[a.slug],readme=guideForCodespace(a);
  assert.ok(e.code&&e.output&&e.challenge&&e.run&&e.file);
  assert.equal(e.file,a.slug+'_example.py',a.id);
  assert.ok(e.code.split('\n').filter(line=>/^\s*#\s/.test(line)).length>=2,a.id+' needs helpful comments');
  assert.match(e.run,a.set===5?/^python -m pytest -q test_\w+_example\.py$/:/^python \w+_example\.py(?:\s|$)/);
  assert.doesNotMatch(readme,/\b(?:test_)?practice\.py\b/,a.id);
  assert.match(readme,/\*\*Optional practice:\*\*/);
  assert.match(readme,/Open in Integrated Terminal/);
  assert.match(readme,/Start → Continue coding/);
  assert.match(readme,/not the separate practice folder/);
  assert.ok(readme.includes(e.code)&&readme.includes(e.transcript||e.output)&&readme.includes(e.run),a.id);
  if(e.input!==undefined){
   assert.ok(e.transcript,a.id+' needs actual interactive session');
   assert.ok(readme.includes('Sample input'));assert.match(readme,/Expected output \(terminal session\)/);
  }else assert.ok(!e.transcript,a.id+' must not invent typed input');
  if(e.eof){
   assert.match(readme,/Ctrl\+D in Codespaces\/Linux/);
   assert.match(readme,/Ctrl\+Z then Enter in Windows/);
   assert.ok(e.transcript.includes('[Ctrl+D]'));
   assert.ok(e.windowsPipe&&readme.includes(e.windowsPipe));
  }
  assert.ok(isGeneratedGuide(a,readme));
  assert.ok(!isGeneratedGuide(a,readme+'student edit'));
 }
});
test('explicit practice open writes outside the assignment and preserves edits',async()=>{
 const a=get('cs50p-0-indoor'), files=new Map([['/school/indoor/indoor.py','student work']]), opened=[];
 const missing=()=>Object.assign(new Error('missing'),{code:'FileNotFound'});
 const vscode={workspace:{workspaceFolders:[{uri:'/school'}],fs:{
  createDirectory:async()=>{},stat:async p=>{if(!files.has(p))throw missing();},
  writeFile:async(p,b)=>{files.set(p,b.toString());},
  rename:async(src,dest,{overwrite})=>{assert.equal(overwrite,false);if(files.has(dest))throw Error('exists');files.set(dest,files.get(src));files.delete(src);},
  delete:async p=>files.delete(p)
 }},Uri:{joinPath:path.join},ViewColumn:{Two:2},window:{showTextDocument:async p=>opened.push(p),showInformationMessage:()=>{},showWarningMessage:()=>{}}};
 const before=files.size;
 assert.equal(before,1);
 assert.equal(await openPracticeExample(vscode,a),true);
 const dest='/school/cs50-practice-examples/indoor/indoor_example.py';
 assert.equal(files.get(dest),examples.indoor.code+'\n');
 files.set(dest,'edited practice');
 assert.equal(await openPracticeExample(vscode,a),true);
 assert.equal(files.get(dest),'edited practice');
 assert.equal(files.get('/school/indoor/indoor.py'),'student work');
 assert.equal(opened.length,2);
});

test('all generated examples can be deliberately opened in separate paths',async()=>{
 const files=new Map(), opened=[];
 const missing=()=>Object.assign(new Error('missing'),{code:'FileNotFound'});
 const vscode={workspace:{workspaceFolders:[{uri:'/school'}],fs:{createDirectory:async()=>{},stat:async p=>{if(!files.has(p))throw missing();},writeFile:async(p,b)=>files.set(p,b.toString()),rename:async(src,dest)=>{assert.ok(!files.has(dest));files.set(dest,files.get(src));files.delete(src);},delete:async p=>files.delete(p)}},Uri:{joinPath:path.join},ViewColumn:{Two:2},window:{showTextDocument:async p=>opened.push(p),showInformationMessage:()=>{},showWarningMessage:()=>{}}};
 assert.equal(files.size,0);
 for(const item of list()){
  const a=get(item.id),e=examples[a.slug];assert.equal(await openPracticeExample(vscode,a),true);assert.equal(files.get('/school/cs50-practice-examples/'+a.slug+'/'+e.file),e.code+'\n');
 }
 assert.equal(files.size,41);assert.equal(opened.length,41);
});

// Simulated filesystem and user choices for an installed older Companion.
function migrationFixture(a,{oldName,oldText='student practice',dirty=false,includeOld=true,includeNew=false,newDirty=false,choice,assignmentState='ready'}={}){
 const base='/school/cs50-practice-examples/'+a.slug+'/';
 const oldPath=base+oldName,newPath=base+examples[a.slug].file;
 const assignmentDir='/school/'+a.slug;
 const assignmentPath=assignmentDir+'/'+a.entryFile;
 const files=new Map();
 if(assignmentState!=='absent')files.set(assignmentDir,'directory');
 if(assignmentState==='ready')files.set(assignmentPath,'student assignment');
 if(includeOld)files.set(oldPath,oldText);
 if(includeNew)files.set(newPath,'student new work');
 const opened=[],messages=[],writes=[],renames=[],deletes=[];
 const textDocuments=[];
 if(dirty)textDocuments.push({uri:oldPath,isDirty:true});
 if(newDirty)textDocuments.push({uri:newPath,isDirty:true});
 const missing=()=>Object.assign(new Error('missing'),{code:'FileNotFound'});
 const vscode={workspace:{workspaceFolders:[{uri:'/school'}],textDocuments,fs:{
  createDirectory:async()=>{},stat:async p=>{if(!files.has(p))throw missing();},
  writeFile:async(p,b)=>{writes.push(p);files.set(p,b.toString());},
  rename:async(src,dest,{overwrite})=>{assert.equal(overwrite,false);renames.push([src,dest]);if(files.has(dest))throw Error('exists');files.set(dest,files.get(src));files.delete(src);},
  delete:async p=>{deletes.push(p);files.delete(p);}
 }},Uri:{joinPath:path.join},ViewColumn:{Two:2},window:{
  showTextDocument:async p=>opened.push(p),
  showInformationMessage:async(message,...options)=>{messages.push({message,options});return options.length?choice:undefined;},
  showWarningMessage:()=>{}
 }};
 return {vscode,files,opened,messages,writes,renames,deletes,oldPath,newPath,assignmentDir,assignmentPath};
}
test('legacy filenames are opened explicitly, never renamed or overwritten',async()=>{
 for(const [id,oldName] of [['cs50p-0-indoor','practice.py'],['cs50p-5-test_fuel','test_practice.py'],['cs50p-7-working','example.py']]){
  const a=get(id),f=migrationFixture(a,{oldName,dirty:true,choice:'Open existing '+oldName});
  assert.equal(await openPracticeExample(f.vscode,a),true);
  assert.deepEqual(f.opened,[f.oldPath]);
  assert.equal(f.files.get(f.oldPath),'student practice');
  assert.equal(f.files.get(f.assignmentPath),'student assignment');
  assert.ok(!f.files.has(f.newPath));
  assert.equal(f.writes.length+f.renames.length+f.deletes.length,0);
  assert.ok(f.messages.at(-1).message.includes(examples[a.slug].run.replace(examples[a.slug].file,oldName)));
 }
});
test('a dirty legacy buffer without a saved file is not silently replaced',async()=>{
 const a=get('cs50p-0-indoor'),f=migrationFixture(a,{oldName:'practice.py',dirty:true,includeOld:false,choice:'Open existing practice.py'});
 assert.equal(await openPracticeExample(f.vscode,a),true);
 assert.deepEqual(f.opened,[f.oldPath]);
 assert.equal(f.writes.length,0);assert.equal(f.renames.length,0);assert.equal(f.deletes.length,0);
});
test('explicit choice creates new assignment-specific example while retaining older file',async()=>{
 const a=get('cs50p-5-test_plates'),f=migrationFixture(a,{oldName:'test_practice.py',dirty:true,choice:'Create new test_plates_example.py'});
 assert.equal(await openPracticeExample(f.vscode,a),true);
 assert.deepEqual(f.opened,[f.newPath]);
 assert.equal(f.files.get(f.oldPath),'student practice');
 assert.equal(f.files.get(f.newPath),examples[a.slug].code+'\n');
 assert.equal(f.renames.length,1);assert.equal(f.renames[0][1],f.newPath);assert.equal(f.deletes.length,0);
});
test('canceling the legacy practice prompt leaves the filesystem untouched',async()=>{
 const a=get('cs50p-0-indoor'),f=migrationFixture(a,{oldName:'practice.py',choice:undefined});
 assert.equal(await openPracticeExample(f.vscode,a),false);
 assert.deepEqual(f.opened,[]);assert.equal(f.files.get(f.oldPath),'student practice');
 assert.ok(!f.files.has(f.newPath));assert.equal(f.writes.length+f.renames.length+f.deletes.length,0);
});
test('existing assignment-specific practice file and dirty unsaved target are preserved',async()=>{
 const a=get('cs50p-0-indoor');
 for(const [includeNew,newDirty] of [[true,false],[false,true],[true,true]]){
  const f=migrationFixture(a,{oldName:'practice.py',includeNew,newDirty});
  assert.equal(await openPracticeExample(f.vscode,a),true);
  assert.deepEqual(f.opened,[f.newPath]);assert.equal(f.files.get(f.oldPath),'student practice');
  if(includeNew)assert.equal(f.files.get(f.newPath),'student new work');
  assert.equal(f.messages.filter(x=>x.options.length).length,0);
  assert.equal(f.writes.length+f.renames.length+f.deletes.length,0);
 }
});

test('practice-open notice matches Start primary action without creating assignment files',async()=>{
 const a=get('cs50p-0-indoor');
 for(const [assignmentState,button] of [['absent','Create starter files'],['ready','Continue coding'],['missingEntry','Inspect assignment folder']]){
  const f=migrationFixture(a,{oldName:'practice.py',includeOld:false,assignmentState});
  assert.equal(await openPracticeExample(f.vscode,a),true);
  assert.deepEqual(f.opened,[f.newPath]);
  assert.ok(f.messages.at(-1).message.includes('Start → '+button));
  assert.equal(f.files.has(f.assignmentDir),assignmentState!=='absent');
  assert.equal(f.files.has(f.assignmentPath),assignmentState==='ready');
  if(assignmentState==='ready')assert.equal(f.files.get(f.assignmentPath),'student assignment');
  assert.ok(f.writes.every(p=>p.startsWith('/school/cs50-practice-examples/indoor/')));
 }
});
test('legacy open also reports the actual assignment action without another tab',async()=>{
 const a=get('cs50p-0-indoor'),f=migrationFixture(a,{oldName:'practice.py',choice:'Open existing practice.py',assignmentState:'absent'});
 assert.equal(await openPracticeExample(f.vscode,a),true);
 assert.deepEqual(f.opened,[f.oldPath]);assert.equal(f.files.get(f.oldPath),'student practice');
 assert.match(f.messages.at(-1).message,/Start → Create starter files/);
 assert.ok(!f.files.has(f.assignmentDir));assert.equal(f.writes.length,0);
});


test('late filesystem results cannot post stale assignment state',async()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require('node:path').join(__dirname,'../src/extension.js'),'utf8');
 const start=source.indexOf(' async refresh(){'),end=source.indexOf('\n async term(',start);
 const posted=[];let release;
 const first=new Promise(resolve=>{release=resolve;});
 const refresh=Function('get','teachingGuide','root','join','exists','assignmentCommands','coachClues','list','version','return ({'+source.slice(start,end)+'}).refresh')(
  get,()=>({}),()=>'/school',path.join,p=>p.endsWith('/indoor')?first:Promise.resolve(false),()=>({}),()=>[],list,require('../package.json').version);
 const companion={id:'cs50p-0-indoor',view:{webview:{postMessage:async msg=>posted.push(msg)}}};
 const old=refresh.call(companion);
 companion.id='cs50p-2-coke';
 await refresh.call(companion);
 release(false);await old;
 assert.equal(posted.length,1);assert.equal(posted[0].assignment.id,'cs50p-2-coke');
});
