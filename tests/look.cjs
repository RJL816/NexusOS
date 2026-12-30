require("./launch.cjs")(async (p, shot, resize) => {
  await resize(1440, 900);
  await shot("home");
  await p.locator('.dock [aria-label="笔记"]').hover();
  await shot("zoom");
  await p.locator('header [aria-label="控制中心"]').click();
  await shot("control");
  await p.keyboard.press("Escape");
  for (let id of ["文件", "笔记", "科研项目", "无限画布", "设置", "Nexus AI"]) {
    await p.locator('.dock [aria-label="' + id + '"]').click();
    await p.mouse.move(5, 400);
    await shot(id);
  }
  await p.keyboard.press("Control+Shift+d");
  await resize(1024, 620);
  await shot("small");
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
