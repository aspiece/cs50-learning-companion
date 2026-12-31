'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {list,get,guideForCodespace,submissionPath}=require('../src/core');

const HEADINGS=[
 '## The problem',
 '## Practice with a different program',
 '## Test your program',
 '## Need help? (optional)',
 '## Check and submit'
];

test('all 41 generated READMEs show the problem, testing, optional learning and submission',()=>{
 const assignments=list();
 assert.equal(assignments.length,41);
 for(const item of assignments){
  const a=get(item.id),readme=guideForCodespace(a);
  assert.deepEqual(readme.match(/^## .+$/gm),HEADINGS,item.id+' has the wrong sections');
  const wordCount=readme.trim().split(/\s+/).length;
  assert.ok(wordCount<=850,item.id+' README has '+wordCount+' words');
  assert.match(readme,/Open runnable example/);
  assert.match(readme,/```python\n[\s\S]+?\n```/);
  assert.match(readme,/Expected output/);
  assert.ok(readme.includes(a.url),item.id+' needs Harvard link');
  assert.match(readme,/CS50P submission status\]\(https:\/\/cs50\.me\/cs50p\)/,item.id+' needs official gradebook');
  assert.match(readme,/CS50P license \(CC BY-NC-SA 4\.0\)/,item.id+' needs Harvard attribution');
  assert.match(readme,/student-friendly summary/,item.id+' must distinguish adaptation from official rules');
  assert.ok(readme.includes('check50 '+submissionPath(a)),item.id+' needs checker');
  assert.ok(readme.includes('submit50 '+submissionPath(a)),item.id+' needs submission command');
  assert.match(readme,/^1\. .+/m,item.id+' needs numbered problem requirements');
  assert.match(readme,/^- .+/m,item.id+' needs test ideas');
  assert.match(readme,/Only send the files Harvard requests/,item.id+' needs submission warning');
  assert.match(readme,/Learning Journal/,item.id+' needs journal warning');
  assert.doesNotMatch(readme,/## Move your code to CS50 Codespaces|## Extra files and useful terms|## Words to know|Python Lab|Download File/i,item.id+' has obsolete directions');
  for(const file of Object.keys(a.files).filter(name=>name.endsWith('.py')))
   assert.ok(readme.includes(file),item.id+' missing '+file);
 }
});

test('Indoor Voice README matches approved short guide',()=>{
 const guide=guideForCodespace(get('cs50p-0-indoor'));
 assert.match(guide,/string method that changes uppercase letters to lowercase/);
 assert.match(guide,/Do you need a new variable/);
 for(const value of ['HELLO','Hello, WORLD!','Python 123'])assert.ok(guide.includes(value));
 assert.ok(guide.includes('python indoor.py'));
});

test('Coke Machine README includes approved six steps and edge-case tests',()=>{
 const guide=guideForCodespace(get('cs50p-2-coke'));
 assert.ok(guide.includes('6. **Show the change.**'));
 assert.match(guide,/invalid coin/);
 assert.match(guide,/Paying more than the cost/);
 assert.ok(guide.includes('python coke.py'));
});

test('test assignments list all Python files and use pytest',()=>{
 const a=get('cs50p-5-test_fuel'),guide=guideForCodespace(a);
 assert.ok(guide.includes('fuel.py'));
 assert.ok(guide.includes('test_fuel.py'));
 assert.ok(guide.includes('pytest test_fuel.py'));
 assert.ok(guide.includes('tests/fuel'));
});

test('file-dependent assignments provide concrete Harvard assets',()=>{
 for(const id of ['cs50p-6-pizza','cs50p-6-scourgify','cs50p-6-shirt','cs50p-8-shirtificate']){
  const a=get(id),guide=guideForCodespace(a);
  assert.match(guide,/\*\*Needed files:\*\*/,id);
  for(const file of a.extraFiles){
   assert.ok(guide.includes(file.name),id+' needs file '+file.name);
   assert.ok(guide.includes(file.url),id+' needs download link for '+file.name);
  }
 }
});

test('unit-test assignment guides distinguish required test functions from optional practice',()=>{
 const counts={test_twttr:1,test_bank:3,test_plates:4,test_fuel:2};
 for(const [slug,count] of Object.entries(counts)){
  const guide=guideForCodespace(get('cs50p-5-'+slug));
  assert.match(guide,new RegExp('Harvard requires at least '+count+' named'));
  assert.match(guide,/The practice example has one function/);
 }
 const fuel=guideForCodespace(get('cs50p-5-test_fuel'));
 assert.match(fuel,/Test convert\(\) return values and its ValueError\/ZeroDivisionError cases/);
 assert.match(fuel,/Separately test the strings returned by gauge\(\)/);
 assert.doesNotMatch(fuel,/exceptions the two functions must raise/);
});
test('interactive examples demonstrate EOF safely and the return path stays explicit',()=>{
 for(const slug of ['taqueria','grocery']){
  const guide=guideForCodespace(get('cs50p-3-'+slug));
  assert.match(guide,/except EOFError/);
  assert.match(guide,/At the final empty prompt, press Ctrl\+D in Codespaces\/Linux/);
  assert.match(guide,/Ctrl\+Z then Enter in Windows/);
  assert.match(guide,/PowerShell alternative:/);
  const expected=slug==='taqueria'?"@('wood','unknown','screws') | python taqueria_example.py":"@('CAD','unknown','cnc','CAD') | python grocery_example.py";
  assert.ok(guide.includes(expected));
  assert.match(guide,/\[Ctrl\+D\]/);
  assert.match(guide,/Start → Continue coding/);
 }
});
