importScripts('./billiard-physics.js','./billiard-golly.js');
onmessage=async({data})=>{try{const result=await LogicBilliardGolly.exportRLE(data.board,{...data.options,onProgress:progress=>postMessage({progress})}),archive=LogicBilliardGolly.packageZIP(result);delete result.text;postMessage({result:{...result,archive}},[archive.buffer]);}catch(error){postMessage({error:error.message});}};
