importScripts('./core.js','./domino-model.js','./billiard-physics.js','./billiard-bus.js','./marble-model.js');
const marbleController=LogicMarble.createController(data=>postMessage(data));
onmessage=event=>marbleController.handle(event.data);
