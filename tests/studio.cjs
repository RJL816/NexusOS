require("./launch.cjs")(async (p, shot) => {
  p.on("console", (m) => console.log(m.type(), m.text().slice(0, 300)));
  const click = (locator) => locator.evaluate((el) => el.click());
  const studio = p.locator('[data-app="studio"]');
  await click(p.locator('.dock [aria-label="编程工坊"]'));
  await click(studio.getByText("创建网页项目"));
  await studio.locator("input").fill("待办清单");
  await click(studio.getByText("使用模板"));
  await click(studio.getByText("运行", { exact: true }));
  await p.waitForTimeout(1300);
  const frame = p.frames().find((f) => f !== p.mainFrame());
  console.log(await studio.locator(".foot").innerText());
  console.log(
    await frame.evaluate(() => [
      document.body.innerHTML,
      document.forms[0]?.onsubmit?.toString(),
    ]),
  );
  await frame.locator("input").fill("test entry");
  await click(frame.locator("button"));
  console.log(await frame.evaluate(() => document.body.innerText));
  await shot("studio");
  if (!(await frame.locator("li").count())) throw Error("No item");
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
