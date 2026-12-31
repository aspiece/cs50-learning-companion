'use strict';
const vscode=require('vscode');
const {html:renderSidebar}=require('./ui');
const {version}=require('../package.json');
const RELEASES_URL='https://github.com/aspiece/cs50-learning-companion/releases';
const {list,get,submissionPath,safeAssignment,guideForCodespace,isGeneratedGuide,assignmentCommands,teachingGuide,CS50_GRADEBOOK}=require('./core');
const {explainTerminalError}=require('./debugging');
const {coachClues}=require('./coach-model');
const updater=require('./updater');
const {openPracticeExample}=require('./practice-example');
const utf=s=>Buffer.from(s,'utf8');
const shellQuote=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";
function root(){return vscode.workspace.workspaceFolders?.[0]?.uri;}
const join=(...u)=>vscode.Uri.joinPath(...u);
async function exists(uri){
 try{await vscode.workspace.fs.stat(uri);return true;}
 catch(e){if(e.code==='FileNotFound')return false;throw e;}
}
async function openFormattedMarkdown(uri,viewColumn=vscode.ViewColumn.One){
 // Open the real Markdown preview editor directly in the requested pane.
 // This avoids leaving a raw README tab in front of the preview.
 try{
  await vscode.commands.executeCommand(
   'vscode.openWith',uri,'vscode.markdown.preview.editor',
   {viewColumn,preview:false,preserveFocus:false}
  );
  return true;
 }catch(error){
  // Older Codespaces versions may not expose the preview editor type.
  // Try the classic built-in Markdown command before falling back to text.
  await vscode.window.showTextDocument(uri,{viewColumn,preview:false});
  try{
   await vscode.commands.executeCommand('markdown.showPreview',uri,undefined,{locked:true});
   return true;
  }catch(fallbackError){
   vscode.window.showWarningMessage('Markdown preview is unavailable here. Showing the text file instead.');
   return false;
  }
 }
}
async function openStarterFiles(a){
 const stillSelected=typeof arguments[1]==='function'?arguments[1]:()=>true;
 const directory=root()?join(root(),a.slug):null;
 if(!directory||!await exists(directory)||!stillSelected())return false;
 const guide=join(directory,'README.md');
 const script=join(directory,a.entryFile);
 // Place the instructions on the left, and the student's Python file on the right.
 // In tests assignments, entryFile is the student test file; the source file is also accessible in Explorer.
 if(await exists(guide)&&stillSelected())await openFormattedMarkdown(guide,vscode.ViewColumn.One);
 if(await exists(script)&&stillSelected())await vscode.window.showTextDocument(script,{viewColumn:vscode.ViewColumn.Two,preview:false});
 return true;
}
function hasUnsavedGuide(uri){
 return vscode.workspace.textDocuments.some(doc=>doc.isDirty&&doc.uri.toString()===uri.toString());
}
async function refreshGeneratedGuide(a,workspace){
 const uri=join(workspace,a.slug,'README.md');
 if(!await exists(uri)||hasUnsavedGuide(uri))return false;
 const current=Buffer.from(await vscode.workspace.fs.readFile(uri));
 const next=utf(guideForCodespace(a));
 if(current.equals(next)||!isGeneratedGuide(a,current.toString('utf8')))return false;
 return replaceGuide(uri,current,next);
}
async function replaceGuide(uri,current,next){
 // Check again after prompts or backups so edits made during an update win.
 if(hasUnsavedGuide(uri)||!await exists(uri))return false;
 const latest=Buffer.from(await vscode.workspace.fs.readFile(uri));
 if(!latest.equals(current)||hasUnsavedGuide(uri))return false;
 await vscode.workspace.fs.writeFile(uri,next);
 return true;
}
async function updateStudentGuide(a){
 safeAssignment(a);
 if(!root()){vscode.window.showWarningMessage('Open your CS50 Codespace workspace first.');return false;}
 const dir=join(root(),a.slug);
 if(!await exists(dir)){vscode.window.showWarningMessage('Create the assignment folder first.');return false;}
 const readme=join(dir,'README.md');
 const next=utf(guideForCodespace(a));
 if(hasUnsavedGuide(readme)){
  vscode.window.showWarningMessage('Save your README edits before updating the guide.');
  return false;
 }
 if(await exists(readme)){
  const current=Buffer.from(await vscode.workspace.fs.readFile(readme));
  if(current.equals(next)){
   vscode.window.showInformationMessage('Your README already uses the latest learning guide.');
   await openStarterFiles(a);
   return false;
  }
  const choice=await vscode.window.showWarningMessage('Replace this README with the latest assignment guide? The Companion will save a copy of the old guide.',{modal:true},'Update README');
  if(choice!=='Update README')return false;
  let n=1,backup;
  do{backup=join(dir,'README.backup-'+n+'.md');n++;}while(await exists(backup));
  await vscode.workspace.fs.writeFile(backup,current);
  if(!await replaceGuide(readme,current,next)){
   vscode.window.showWarningMessage('The README changed while the update was open. Open the guide and try again.');
   return false;
  }
 }else{
  await vscode.workspace.fs.writeFile(readme,next);
 }
 await openStarterFiles(a);
 vscode.window.showInformationMessage('Student README updated.');
 return true;
}
async function createStarter(a){
 safeAssignment(a);
 if(!root()){vscode.window.showWarningMessage('Open a folder in your CS50 Codespace first.');return false;}
 const dir=join(root(),a.slug);
 if(await exists(dir)){
  vscode.window.showInformationMessage('Folder already exists. Your code was not changed.');
  await openStarterFiles(a);
  return false;
 }
 await vscode.workspace.fs.createDirectory(dir);
 for(const [name,content] of Object.entries(a.files)){
   await vscode.workspace.fs.writeFile(join(dir,name),utf(name==='README.md'?guideForCodespace(a):content));
 }
 await openStarterFiles(a);
 vscode.window.showInformationMessage('Starter ready. Read the guide, then write your own code.');
 return true;
}

async function reloadStarter(a){
 safeAssignment(a);
 const workspace=root();
 if(!workspace){vscode.window.showWarningMessage('Open your CS50 Codespace workspace first.');return false;}
 const dir=join(workspace,a.slug);
 if(!await exists(dir)){vscode.window.showWarningMessage('Create the assignment folder first.');return false;}
 // Guard repeated clicks while the confirmation or filesystem work is pending.
 if(reloadStarter.busy)return false;
 reloadStarter.busy=true;
 let backup;
 try{
  const names=Object.keys(a.files).filter(name=>name.endsWith('.py'));
  const paths=names.map(name=>join(dir,name));
  const dirty=()=>paths.some(uri=>hasUnsavedGuide(uri));
  if(dirty()){vscode.window.showWarningMessage('Save your Python edits before reloading starter code so they can be backed up.');return false;}
  const originals=new Map();
  for(const uri of paths)originals.set(uri,await exists(uri)?Buffer.from(await vscode.workspace.fs.readFile(uri)):null);
  const choice=await vscode.window.showWarningMessage(
   'Reload starter code for '+a.title+'? This replaces '+names.join(', ')+'. Your current saved code will be backed up outside the assignment folder. Your README and other files will stay unchanged.',
   {modal:true},'Back up and reload');
  if(choice!=='Back up and reload')return false;
  async function unchanged(uri){
   if(hasUnsavedGuide(uri))return false;
   const previous=originals.get(uri),present=await exists(uri);
   return previous===null?!present:present&&previous.equals(Buffer.from(await vscode.workspace.fs.readFile(uri)));
  }
  for(const uri of paths)if(!await unchanged(uri)){vscode.window.showWarningMessage('Your code changed while reload was open. No starter files were replaced. Try again.');return false;}
  const backupRoot=join(workspace,'starter-code-backups',a.slug);
  let n=1;
  do{backup=join(backupRoot,'reload-'+n);n++;}while(await exists(backup));
  await vscode.workspace.fs.createDirectory(backup);
  // Finish every backup before replacing any source or test file.
  for(let i=0;i<names.length;i++)if(originals.get(paths[i])!==null)
   await vscode.workspace.fs.writeFile(join(backup,names[i]),originals.get(paths[i]));
  for(const uri of paths)if(!await unchanged(uri)){vscode.window.showWarningMessage('Your code changed during backup. No starter files were replaced. Try again.');return false;}
  for(let i=0;i<names.length;i++){
   if(!await unchanged(paths[i]))throw Error('A Python file changed during reload.');
   await vscode.workspace.fs.writeFile(paths[i],utf(a.files[names[i]]));
  }
  await openStarterFiles(a);
  vscode.window.showInformationMessage('Starter code reloaded. Your previous code is in starter-code-backups/'+a.slug+'/reload-'+(n-1)+'/ at the workspace root.');
  return true;
 }catch(error){
  vscode.window.showWarningMessage('Starter reload did not finish. '+(backup?'Check the backup folder '+backup.toString()+' before continuing. ':'No files were replaced before backup. ')+String(error.message||error));
  return false;
 }finally{reloadStarter.busy=false;}
}

async function saveAssignmentEdits(directory){
 const dirty=()=>vscode.workspace.textDocuments.filter(doc=>doc.isDirty&&
  doc.uri.scheme===directory.scheme&&doc.uri.authority===directory.authority&&
  doc.uri.path.startsWith(directory.path+'/'));
 const documents=dirty();
 if(!documents.length)return true;
 const choice=await vscode.window.showWarningMessage(
  'Save your assignment edits before opening the terminal command?',{modal:true},'Save and continue');
 if(choice!=='Save and continue')return false;
 for(const doc of documents){
  if(doc.isDirty&&!await doc.save()){
   vscode.window.showWarningMessage('Could not save '+doc.fileName+'. Save it and try again.');
   return false;
  }
 }
 if(!dirty().length)return true;
 vscode.window.showWarningMessage('Your assignment still has unsaved edits. Save them and try again.');
 return false;
}

class Companion {
 constructor(ctx){this.ctx=ctx;const saved=ctx.workspaceState.get('selectedAssignment');this.id=list().some(a=>a.id===saved)?saved:list()[0].id;this.updateStatus={state:'idle'};this.updateBusy=false;this.updateChecked=false;}
 resolveWebviewView(view){
  this.view=view;
  view.webview.options={enableScripts:true,localResourceRoots:[vscode.Uri.joinPath(this.ctx.extensionUri,'media')]};
  // Register the message handler before loading the page so the initial ready event is never missed.
  view.webview.onDidReceiveMessage(msg=>{void this.handle(msg);},null,this.ctx.subscriptions);
  view.webview.html=renderSidebar(view.webview,this.ctx.extensionUri);
 }

 async sendUpdateStatus(next){
  this.updateStatus=next;
  if(this.view)await this.view.webview.postMessage({type:'updateStatus',...next});
 }
 async checkUpdates(silent=false,autoInstall=false){
  if(this.updateBusy)return;
  this.updateBusy=true;
  try{
   await this.sendUpdateStatus({state:'checking'});
   const release=await updater.checkForUpdate(version);
   if(!release){
    await this.sendUpdateStatus({state:'current',installed:version});
    if(!silent)vscode.window.showInformationMessage('GCI CS50 Companion v'+version+' is up to date.');
    return;
   }
   await this.sendUpdateStatus({state:'available',installed:version,latest:release.version});
   if(!autoInstall){
    const choice=await vscode.window.showInformationMessage(
     'GCI CS50 Companion v'+release.version+' is available (installed: v'+version+'). Install the verified update now?',
     {modal:true},'Install update'
    );
    if(choice!=='Install update')return;
   }
   await this.sendUpdateStatus({state:'installing',latest:release.version});
   const folder=this.ctx.globalStorageUri.fsPath;
   const file=await updater.downloadVerified(release,folder);
   try{
    await updater.installWithCodeCLI(file);
   }catch(error){
    await this.sendUpdateStatus({state:'manual',latest:release.version});
    const action=await vscode.window.showWarningMessage(
     'Companion v'+release.version+' was verified but automatic installation failed. Use Extensions → … → Install from VSIX and choose: '+file,
     'Copy VSIX path','Open Extensions'
    );
    if(action==='Copy VSIX path')await vscode.env.clipboard.writeText(file);
    if(action==='Open Extensions')await vscode.commands.executeCommand('workbench.view.extensions');
    return;
   }
   await this.sendUpdateStatus({state:'installed',latest:release.version});
   const dirty=vscode.workspace.textDocuments.some(doc=>doc.isDirty);
   const action=await vscode.window.showInformationMessage(
    'CS50 Companion v'+release.version+' was installed automatically. '+
     (dirty?'Save your open changes before reloading Codespaces.':'Reload Codespaces to use the new version.'),
    {modal:true},'Reload now','Later'
   );
   if(action==='Reload now'){
    // VS Code handles any remaining unsaved editor changes during reload.
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
   }
  }catch(error){
   const message=(error&&error.message?error.message:String(error)).slice(0,450);
   await this.sendUpdateStatus({state:'error',message});
   if(!silent||autoInstall)
    vscode.window.showWarningMessage('Could not update GCI CS50 Companion: '+message+'. Your current extension and assignment files are unchanged.');
  }finally{this.updateBusy=false;}
 }

 async refreshExistingGuides(workspace){
  const results=await Promise.allSettled(list().map(item=>refreshGeneratedGuide(get(item.id),workspace)));
  const updated=results.filter(result=>result.status==='fulfilled'&&result.value).length;
  if(updated)vscode.window.showInformationMessage('Updated '+updated+' CS50 assignment '+(updated===1?'README.':'READMEs.'));
  if(results.some(result=>result.status==='rejected')){
   vscode.window.showWarningMessage('Some CS50 READMEs could not be checked. You can update them from More options.');
  }
 }
 async refresh(){
  if(!this.view)return;
  const revision=this.refreshRevision=(this.refreshRevision||0)+1;
  const a=get(this.id);
  const learning=teachingGuide(a);
  const directory=root()?join(root(),a.slug):null;
  const folderExists=directory?await exists(directory):false;
  const guideExists=folderExists?await exists(join(directory,'README.md')):false;
  const entryExists=folderExists?await exists(join(directory,a.entryFile)):false;
  const commands=assignmentCommands(a);
  const testExists=folderExists&&commands.test?await exists(join(directory,commands.testFile)):false;
  const coach={clues:{
    understand:coachClues(a,learning,'understand'),
    coding:coachClues(a,learning,'coding'),
    debug:coachClues(a,learning,'debug')
  }};
  if(revision!==this.refreshRevision||a.id!==this.id||!this.view)return;
  await this.view.webview.postMessage({type:'state',version,options:list().map(x=>({id:x.id,title:x.title,slug:x.slug,set:x.set})),assignment:{id:a.id,title:a.title,slug:a.slug,set:a.set,entryFile:a.entryFile,description:a.description},folderExists,guideExists,entryExists,commands,testExists,coach});
 }
 async term(a,kind){
  const reportKind=kind==='test'?'run':kind;
  const report=async status=>{
   if(this.view&&['run','check','style'].includes(reportKind))
    await this.view.webview.postMessage({type:'testTerminalStatus',kind:reportKind,assignmentId:a.id,status});
  };
  if(!root()){vscode.window.showWarningMessage('Open a CS50 Codespace folder first.');await report('missing');return false;}
  const dir=join(root(),a.slug);
  if(!await exists(dir)){vscode.window.showWarningMessage('Create the assignment folder first.');await report('missing');return false;}
  const entry=a.entryFile;
  const commands=assignmentCommands(a);
  if(kind==='test'&&!commands.test)return false;
  const file=kind==='test'?commands.testFile:entry;
  if(!file||!await exists(join(dir,file))){
   vscode.window.showWarningMessage('Add the assignment file in Explorer first.');
   await report('missing');
   return false;
  }
  if(kind!=='style'&&!await saveAssignmentEdits(dir)){await report('canceled');return false;}
  const path=submissionPath(a);
  const cmd=kind==='run'?commands.run:
   kind==='test'?commands.test:
   kind==='style'?'style50 '+entry:
   'bash '+shellQuote(join(this.ctx.extensionUri,'src','clean-cs50-command.sh').fsPath)+' '+
   shellQuote(kind==='check'?'check50':'submit50')+' '+shellQuote(path);
  const term=vscode.window.createTerminal({name:'CS50 '+a.slug,cwd:dir});term.show();
  term.sendText(cmd,true);
  await report('opened');
  return true;
 }
 async handle(m){
  if(!m||typeof m.type!=='string')return;
  try{
   if(m.type==='ready'){
    await this.refresh();
    const workspace=root();
    if(workspace){
     this.guideRefresh??=this.refreshExistingGuides(workspace);
     await this.guideRefresh;
    }
    await this.sendUpdateStatus(this.updateStatus);
    if(!this.updateChecked){this.updateChecked=true;void this.checkUpdates(true,true);}
    if(!this.initialPreviewOpened){
     this.initialPreviewOpened=true;
     const selected=get(this.id);
     if(root()&&await exists(join(root(),selected.slug)))await openStarterFiles(selected);
    }
    return;
   }
   if(m.type==='select'){
    if(!list().some(a=>a.id===m.id))return;
    this.id=m.id;
    const selection=this.selectionRevision=(this.selectionRevision||0)+1;
    const selected=get(m.id),stillSelected=()=>this.id===m.id&&this.selectionRevision===selection;
    await this.ctx.workspaceState.update('selectedAssignment',selected.id);
    if(!stillSelected())return;
    await this.refresh();
    if(stillSelected()&&root())await openStarterFiles(selected,stillSelected);
    return;
   }
   const a=get(this.id);
   switch(m.type){
    case 'create':await createStarter(a);await this.refresh();break;
    case 'reloadStarter':await reloadStarter(a);await this.refresh();break;
    case 'openPracticeExample':{
     if(!list().some(item=>item.id===m.assignmentId))return;
     const practiceAssignment=get(m.assignmentId);
     await openPracticeExample(vscode,practiceAssignment);break;
    }
    case 'openFiles':await openStarterFiles(a);break;
    case 'cs50Status':{
     await vscode.env.openExternal(vscode.Uri.parse(CS50_GRADEBOOK));break;
    }
    case 'openFolder':{
     if(!root()){vscode.window.showWarningMessage('Open a Codespace folder first.');break;}
     const dir=join(root(),a.slug);
     if(!await exists(dir)){vscode.window.showWarningMessage('This assignment folder does not exist yet.');break;}
     // Reveal the existing directory; do not create or replace any files.
     try{await vscode.commands.executeCommand('revealInExplorer',dir);}
     catch(error){vscode.window.showWarningMessage('Find '+a.slug+'/ in Explorer. Your files have not been changed.');}
     break;
    }
    case 'updateGuide':await updateStudentGuide(a);await this.refresh();break;
    case 'checkUpdate':await this.checkUpdates(false);break;
    case 'official':await vscode.env.openExternal(vscode.Uri.parse(a.url));break;
    case 'guide':{
      if(!root())break;
      const uri=join(root(),a.slug,'README.md');
      if(await exists(uri))await openFormattedMarkdown(uri,vscode.ViewColumn.One);
      else vscode.window.showWarningMessage('Create the starter folder first.');
      break;
    }
    case 'run':case 'test':case 'check':case 'style':await this.term(a,m.type);break;
    case 'useClipboardDebug':{
     const requestId=Number.isSafeInteger(m.requestId)?m.requestId:0;
     if(m.assignmentId!==this.id)break;
     try{
      const content=await vscode.env.clipboard.readText();
      if(!content.trim())throw new Error('Copy the error or check50 output from the terminal first.');
      if(content.length>6000)throw new Error('Copy just the error details (up to 6,000 characters).');
      if(this.view)await this.view.webview.postMessage({
       type:'debugText',assignmentId:a.id,requestId,ok:true,text:content
      });
     }catch(error){
      if(this.view)await this.view.webview.postMessage({
       type:'debugText',assignmentId:a.id,requestId,ok:false,
       error:(error.message||String(error)).slice(0,220)
      });
     }
     break;
    }
    case 'analyzeError':{
     const requestId=Number.isSafeInteger(m.requestId)?m.requestId:0;
     if(m.assignmentId!==this.id)break;
     try{
      const advice=explainTerminalError(m.errorText);
      if(this.view)await this.view.webview.postMessage({
       type:'testDebugAdvice',assignmentId:a.id,requestId,ok:true,advice
      });
     }catch(error){
      if(this.view)await this.view.webview.postMessage({
       type:'testDebugAdvice',assignmentId:a.id,requestId,ok:false,
       error:(error.message||String(error)).slice(0,200)
      });
     }
     break;
    }

    case 'submit':{
      const ok=await vscode.window.showWarningMessage('Submit your own work to CS50? The extension will stage only the reviewed required files and stop if unexpected items are present. Check the file list CS50 shows before you confirm.',{modal:true},'Run submit50');
      if(ok==='Run submit50')await this.term(a,'submit');
      break;
    }
   }
  }catch(e){vscode.window.showErrorMessage('CS50 Companion: '+(e.message||String(e)));}
 }
}
function activate(ctx){
 const provider=new Companion(ctx);
 ctx.subscriptions.push(vscode.window.registerWebviewViewProvider('cs50Companion.sidebar',provider));
 ctx.subscriptions.push(vscode.commands.registerCommand('cs50Companion.openReleases',()=>vscode.env.openExternal(vscode.Uri.parse(RELEASES_URL))));
 ctx.subscriptions.push(vscode.commands.registerCommand('cs50Companion.checkForUpdates',()=>provider.checkUpdates(false)));
 ctx.subscriptions.push(vscode.commands.registerCommand('cs50Companion.createStarter',async()=>{
  const choice=await vscode.window.showQuickPick(list().map(a=>({label:a.title,description:'Set '+a.set,id:a.id})),{placeHolder:'Choose an assignment'});
  if(choice)await createStarter(get(choice.id));
 }));
}
module.exports={activate,reloadStarter,createStarter,openStarterFiles,updateStudentGuide,openFormattedMarkdown};
