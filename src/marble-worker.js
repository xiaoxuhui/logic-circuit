importScripts('./core.js','./domino-model.js','./marble-model.js');
const marbleController=LogicMarble.createController(data=>postMessage(data));
onmessage=event=>marbleController.handle(event.data);
