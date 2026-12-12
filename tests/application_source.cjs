const fs=require('node:fs');
const path=require('node:path');

module.exports=function applicationSource(root=path.resolve(__dirname,'..')){
  return fs.readFileSync(path.join(root,'index.html'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-registry.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-platform-services.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-runtime.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-application-lifecycle.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-application-lifecycle-persistence.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-command-centre.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-view-engine.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-extraction.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-layout.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-workflow-service.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-approval-centre.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-record-workspace.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-reporting-engine.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-dashboard-designer.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-automation-engine.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-automation-centre.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-integration-engine.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-integration-centre.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-priority-module-adapters.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-extracted-module-adapters.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-applications-admin.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-workflow-studio.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-work-centre.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-static-event-handlers.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-generated-event-handlers.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-runtime-event-handlers.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-event-handlers-batch-1.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-event-handlers-batch-2.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-event-handlers-batch-3.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-event-handlers-batch-4.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-module-event-handlers-batch-5.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-core.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-ppe-core-workspace.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-record-edit-session.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-action-editor.js'),'utf8')+'\n'+
    fs.readFileSync(path.join(root,'auris-detached-modules.js'),'utf8');
};
