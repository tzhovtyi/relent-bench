import { defaultConfig } from './runner/protocol';
import { run } from './runner/run';
import { captureEnvironment, runOneBlock } from './runner/session';
import { scenarios } from './scenarios';
import { renderMedianPreview } from './ui/preview';
import { downloadProtocol } from './ui/save';

window.relentBench = { runOneBlock, captureEnvironment };

const app = document.getElementById('app')!;
const label = document.createElement('input');
const controls = document.createElement('p');
const status = document.createElement('p');
const preview = document.createElement('pre');

label.placeholder = 'run label';
controls.append(label);
app.append(controls, status, preview);

const buttons = scenarios.map((scenario) => {
  const button = document.createElement('button');
  button.textContent = `Run ${scenario.id}`;
  button.addEventListener('click', () => void runScenario(scenario.id));
  controls.append(button);
  return button;
});

function setEnabled(enabled: boolean): void {
  label.disabled = !enabled;
  for (const button of buttons) button.disabled = !enabled;
}

async function runScenario(scenarioId: string): Promise<void> {
  if (label.value === '') {
    status.textContent = 'Enter a run label first';
    return;
  }
  setEnabled(false);
  status.textContent = `Run of ${scenarioId} in progress`;
  preview.textContent = '';
  try {
    const protocol = await run({ ...defaultConfig, runLabel: label.value, scenarioIds: [scenarioId] });
    const name = downloadProtocol(protocol);
    status.textContent = `Downloaded ${name}; move it to results/raw/${label.value}/`;
    preview.textContent = `Medians over repeats, not the analysis of the run\n\n${renderMedianPreview(protocol)}`;
  } catch (error) {
    status.textContent = `Error: ${String(error)}`;
  } finally {
    setEnabled(true);
  }
}
