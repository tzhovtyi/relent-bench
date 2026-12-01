import { defaultConfig, run } from "./runner/run";

const app = document.getElementById("app")!;
const button = document.createElement("button");
const status = document.createElement("p");
const output = document.createElement("pre");
button.textContent = "Run";
app.append(button, status, output);

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Run in progress";
  output.textContent = "";
  try {
    const protocol = await run(defaultConfig);
    output.textContent = JSON.stringify(protocol, null, 2);
  } catch (error) {
    status.textContent = `Error: ${String(error)}`;
  } finally {
    button.disabled = false;
  }
});
