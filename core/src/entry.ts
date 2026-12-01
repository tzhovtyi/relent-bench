import { defaultConfig, run } from './runner/run';
import { scenarios } from './scenarios';
import type { ScenarioId } from './types';
import { renderMedianPreview } from './ui/preview';
import { saveProtocol } from './ui/save';

const app = document.getElementById('app')!;
const label = document.createElement('input');
const controls = document.createElement('p');
const status = document.createElement('p');
const preview = document.createElement('pre');
const raw = document.createElement('details');
const rawTitle = document.createElement('summary');
const rawBody = document.createElement('pre');

label.placeholder = 'run label';
rawTitle.textContent = 'Protocol as recorded';
raw.append(rawTitle, rawBody);
raw.hidden = true;
controls.append(label);
app.append(controls, status, preview, raw);

const buttons = scenarios.map((scenario) => {
  const button = document.createElement('button');
  button.textContent = `Run ${scenario.id}`;
  button.addEventListener('click', () => {
    void runScenario(scenario.id);
  });
  controls.append(button);
  return button;
});

function setEnabled(enabled: boolean): void {
  label.disabled = !enabled;
  for (const button of buttons) button.disabled = !enabled;
}

async function runScenario(scenarioId: ScenarioId): Promise<void> {
  if (label.value === '') {
    status.textContent = 'Enter a run label first';
    return;
  }
  setEnabled(false);
  status.textContent = `Run of ${scenarioId} in progress`;
  preview.textContent = '';
  raw.hidden = true;
  try {
    const protocol = await run({
      ...defaultConfig,
      runLabel: label.value,
      scenarioIds: [scenarioId],
    });
    const saved = await saveProtocol(protocol);
    status.textContent = saved.downloaded
      ? `Downloaded ${saved.path}; move it under results/raw/ by hand. Not written by the server: ${saved.reason}`
      : `Written to results/raw/${saved.path}`;
    preview.textContent = `Medians over repeats, not the analysis of the run\n\n${renderMedianPreview(protocol)}`;
    rawBody.textContent = JSON.stringify(protocol, null, 2);
    raw.hidden = false;
  } catch (error) {
    status.textContent = `Error: ${String(error)}`;
  } finally {
    setEnabled(true);
  }
}
