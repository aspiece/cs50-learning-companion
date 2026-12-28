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
  assert.ok(readme.includes(e.code)&&readme.includes(e.output)&&readme.includes(e.run),a.id);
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
 const dest='/school/cs50-practice-examples/indoor/practice.py';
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
