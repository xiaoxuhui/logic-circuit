(() => {
  'use strict';
  const buttons = [];
  let session = null;
  let timer;
  const notice = document.createElement('div');
  notice.className = 'record-notice';
  notice.setAttribute('role', 'status');
  let hideNotice;
  function notify(text) {
    clearTimeout(hideNotice);
    notice.textContent = text;
    (document.querySelector('dialog[open]') || document.body).append(notice);
    hideNotice = setTimeout(() => notice.remove(), 4500);
  }

  function update() {
    const recording = session?.recorder?.state === 'recording';
    const seconds = recording ? Math.floor((performance.now() - session.start) / 1000) : 0;
    const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
    for (const button of buttons) {
      button.disabled = !!session && !recording;
      button.setAttribute('aria-pressed', String(recording));
      button.title = recording ? '停止录屏并下载视频' : '选择当前游戏标签页录制，仅录画面';
      button.textContent = recording ? '停止 ' + time : session ? (session.recorder ? '保存中' : '选择中') : '录屏';
    }
  }

  function release(current) {
    clearInterval(timer);
    current.stream?.getTracks().forEach(track => track.stop());
    session = null;
    update();
  }

  function save(current) {
    release(current);
    if (!current.chunks.length) return notify('没有录到画面，请重新录制。');
    const type = current.chunks[0].type || current.recorder.mimeType;
    const url = URL.createObjectURL(new Blob(current.chunks, {type}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '逻辑工坊-' + new Date().toISOString().replace(/[:.]/g, '-') + (type.includes('mp4') ? '.mp4' : '.webm');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notify(current.error ? '录制中断，已尝试下载录到的片段。' : '录屏已结束，请在浏览器下载中查看视频。');
  }

  function stop() {
    if (session?.recorder?.state !== 'recording') return;
    session.recorder.stop();
    update();
  }

  async function toggle() {
    if (session) return stop();
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      return notify('当前浏览器不支持录屏，请用桌面版 Chrome 或 Edge 打开本地游戏。');
    }
    notice.remove();
    const current = session = {chunks: []};
    update();
    try {
      current.stream = await navigator.mediaDevices.getDisplayMedia({
        video: {displaySurface: 'browser', frameRate: {ideal: 30}},
        audio: false, preferCurrentTab: true, monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude'
      });
      const [track] = current.stream.getVideoTracks();
      if (!track || track.readyState === 'ended') return release(current);
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = current.recorder = new MediaRecorder(current.stream, mimeType ? {mimeType} : {});
      recorder.ondataavailable = event => { if (event.data.size) current.chunks.push(event.data); };
      recorder.onerror = () => { current.error = true; };
      recorder.onstop = () => save(current);
      track.addEventListener('ended', stop, {once:true});
      recorder.start(1000);
      current.start = performance.now();
      update();
      timer = setInterval(update, 1000);
    } catch (error) {
      release(current);
      notify(['AbortError','NotAllowedError'].includes(error.name)
        ? '未开始录屏。请在浏览器中选择当前标签页并允许共享。'
        : '无法启动录屏，请检查浏览器的屏幕共享权限。');
    }
  }

  for (const bar of document.querySelectorAll('.library, .minecraft-header nav, .domino-header nav')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'record-screen subtle';
    button.addEventListener('click', toggle);
    if (bar.classList.contains('library')) bar.querySelector('#export-clear').after(button);
    else bar.prepend(button);
    buttons.push(button);
  }
  update();
})();
