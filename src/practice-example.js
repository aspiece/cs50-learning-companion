'use strict';
const {randomUUID}=require('node:crypto');
const examples=require('../content/practice-examples.json');
const {safeAssignment}=require('./core');
let busy=false;
async function openPracticeExample(vscode,a){
 safeAssignment(a);
 const workspace=vscode.workspace.workspaceFolders?.[0]?.uri;
 if(!workspace){vscode.window.showWarningMessage('Open a Codespace folder first.');return false;}
 if(busy)return false;
 busy=true;
 const fs=vscode.workspace.fs;
 const join=(...parts)=>vscode.Uri.joinPath(...parts);
 const entry=examples[a.slug];
 const dir=join(workspace,'cs50-practice-examples',a.slug);
 const target=join(dir,entry.file);
 const isDirty=uri=>(vscode.workspace.textDocuments||[]).some(doc=>doc.isDirty&&String(doc.uri)===String(uri));
 async function exists(uri){try{await fs.stat(uri);return true;}catch(e){if(e.code==='FileNotFound')return false;throw e;}}
 let temp;
 try{
  await fs.createDirectory(dir);
  if(!isDirty(target)&&!await exists(target)){
   // Earlier versions created one of these generic filenames. Never rename, delete
   // or overwrite them; let the learner decide which file to open.
   const oldNames=[];
   for(const name of ['practice.py','test_practice.py','example.py']){
    const uri=join(dir,name);
    if(isDirty(uri)||await exists(uri))oldNames.push(name);
   }
   if(oldNames.length){
    const createLabel='Create new '+entry.file;
    const oldLabels=oldNames.map(name=>'Open existing '+name);
    const choice=await vscode.window.showInformationMessage(
     'An earlier practice file is here. Your previous work will be kept. Open it, or create the new commented example.',
     ...oldLabels,createLabel);
    if(oldLabels.includes(choice)){
     const oldName=oldNames[oldLabels.indexOf(choice)];
     const oldUri=join(dir,oldName);
     await vscode.window.showTextDocument(oldUri,{viewColumn:vscode.ViewColumn.Two,preview:false});
     const oldRun=entry.run.replace(entry.file,oldName);
     vscode.window.showInformationMessage('Opened '+oldName+' without changing it. In Explorer, right-click cs50-practice-examples/'+a.slug+' and choose Open in Integrated Terminal, then run '+oldRun+'.');
     return true;
    }
    if(choice!==createLabel)return false;
   }
   // A student may create or edit the new file while choosing. Recheck before
   // writing; rename with overwrite:false protects a concurrent disk write.
   if(!isDirty(target)&&!await exists(target)){
    temp=join(dir,'.practice-'+randomUUID()+'.tmp');
    await fs.writeFile(temp,Buffer.from(entry.code+'\n','utf8'));
    if(!isDirty(target)){
     try{await fs.rename(temp,target,{overwrite:false});temp=null;}
     catch(e){if(!isDirty(target)&&!await exists(target))throw e;}
    }
   }
  }
  await vscode.window.showTextDocument(target,{viewColumn:vscode.ViewColumn.Two,preview:false});
  vscode.window.showInformationMessage('Opened '+entry.file+'. In Explorer, right-click cs50-practice-examples/'+a.slug+' and choose Open in Integrated Terminal, then run '+entry.run+'. Return to Start → Continue coding for your assignment. Your assignment is unchanged.');
  return true;
 }catch(e){
  vscode.window.showWarningMessage('Could not open the practice example: '+String(e.message||e));return false;
 }finally{
  if(temp)try{await fs.delete(temp);}catch{}
  busy=false;
 }
}
module.exports={openPracticeExample};
