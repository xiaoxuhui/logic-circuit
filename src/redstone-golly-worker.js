importScripts('./core.js','./domino-model.js','./billiard-physics.js','./billiard-golly.js','./redstone-golly.js');
onmessage=({data})=>{try{
  const pattern=LogicRedstoneGolly.compile(data.source),text=LogicRedstoneGolly.toRLE(pattern,data.saveComments||[]),rule=LogicRedstoneGolly.RULE;
  const archive=LogicBilliardGolly.packageZIP({},{files:[[rule+'.rule',LogicRedstoneGolly.ruleText],['Circuit.rle',text],['README.txt',
    '数字红石电路 → Golly\n\n在 Golly 选择 File → Open，打开 ZIP，再点击 Circuit.rle。\n包内的 '+rule+'.rule 会自动安装。也可以解压后将规则复制到 Golly 的 Rules 文件夹。\n\n交叉格的状态 43、44、45、46 分别是 上/右 00、01、10、11；其它方向也各有四种状态。两路独立更新，不作或运算。\n输入端状态 31 = 0，32 = 1。输出灯状态 41 = 0，42 = 1。坐标在图案注释中。\n\n这是数字红石模型，保留二进制信号、门逻辑和独立交叉，不复制三维方块摆放、15级信号衰减或游戏刻时序。延迟线转为一代缓冲格，反馈会在格子内继续传播，时序不同于主电路的全局下一拍。\n']]});
  postMessage({archive,bridges:pattern.bridges,inputs:pattern.inputs.length,outputs:pattern.outputs.length,delays:pattern.delays},[archive.buffer]);
}catch(error){postMessage({error:error.message});}};
