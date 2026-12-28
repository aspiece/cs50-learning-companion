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
 async function exists(uri){try{await fs.stat(uri);return true;}catch(e){if(e.code==='FileNotFound')return false;throw e;}}
 let temp;
 try{
  await fs.createDirectory(dir);
  const openedUnsaved=(vscode.workspace.textDocuments||[]).some(doc=>doc.isDirty&&String(doc.uri)===String(target));
  if(!openedUnsaved&&!await exists(target)){
   temp=join(dir,'.practice-'+randomUUID()+'.tmp');
   await fs.writeFile(temp,Buffer.from(entry.code+'\n','utf8'));
   try{await fs.rename(temp,target,{overwrite:false});temp=null;}
   catch(e){if(!await exists(target))throw e;}
  }
  await vscode.window.showTextDocument(target,{viewColumn:vscode.ViewColumn.Two,preview:false});
  vscode.window.showInformationMessage('Practice example opened. From the workspace root: cd cs50-practice-examples/'+a.slug+' then '+entry.run+'. Your assignment is unchanged.');
  return true;
 }catch(e){
  vscode.window.showWarningMessage('Could not open the practice example: '+String(e.message||e));return false;
 }finally{
  if(temp)try{await fs.delete(temp);}catch{}
  busy=false;
 }
}
module.exports={openPracticeExample};
