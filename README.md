# relent-bench

A bench for measuring how much interruptible computations keep the browser from
rendering frames, and for comparing ways of yielding the main thread.

MVP.

*[Русская версия ниже](#relent-bench-ru).*

## How to run

```
npm install
npm run dev      # on localhost:4173
```

## How to use

Open the page, press "Run", wait for it to finish.
A run takes a few minutes.

The result is a JSON protocol containing the following metrics:

```ts
interface FrameMetrics {
  maxBlockingMs: number;
  totalBlockingMs: number;
  framesRendered: number;
  framesSkipped: number;
  framesExpected: number;
}
```

Default executors:

- `reference` (synchronous, the baseline for comparison),
- `exhaust` (a generator driven to completion without yielding),
- `manual-chunked-20000` (manual static chunking by 20,000 points via `setTimeout`).

Run parameters (scenarios, executors, seeds) live in `defaultConfig`
in `core/src/runner/run.ts`.

## How to add your own executor

Your own way of yielding the thread is added as a single file and from then on is
measured on equal terms with the control levels: on the same input data, in the
same random order of blocks, under the same background load.

1. Create a file in `core/src/executors/` exporting an `Executor<Form.Generator>`
   (or an `Executor<Form.Plain>`, if the mechanism does not require a generator):

```ts
import { Form, Level } from "../types";
import type { Executor } from "../types";

export const myExecutor: Executor<Form.Generator> = {
  id: "my-executor",
  level: Level.Evaluated,
  form: Form.Generator,
  run: async (implementation, input) => {
    const iterator = implementation(input);
    for (;;) {
      const step = iterator.next();
      if (step.done) return step.value;
      // the decision of when and how to yield the thread goes here
    }
  },
};
```

2. Add it to the `executors` array in `core/src/executors/index.ts`.

Requirements for `run`: return exactly the result the scenario implementation
produces (the hash is computed from it and checked against the control level for
a matching result). `level: Level.Evaluated` distinguishes the executor under
study from control levels 1-3 in the protocol.

Ready examples: `core/src/executors/scheduler.ts` (chunking by a budget of
uninterrupted work, yielding via `scheduler.yield` or `setTimeout`),
`core/src/executors/manual-chunked.ts` (static chunking by a number of points).

## What's next

- **Scenarios S1, S3, S4, S5.** Right now there is only 1 scenario (a table filter
  with a fold over groups). They are added in `core/src/scenarios/index.ts` and do
  not touch the rest of the code.
- **Automatic aggregation.** `results/analysis/` is empty. Protocol processing for
  runs will live there.
- **Choice of load level.**
- **Driver.** A separate `driver/` layer on Playwright: startup, reloading between
  blocks, CPU throttling, input injection. Without it, input response latency is not
  measured (an event originating in page code waits on the same blocked thread and
  always yields zero) and configurations differing by single milliseconds are
  indistinguishable.
- **UI, low priority.**

---

<a id="relent-bench-ru"></a>

# relent-bench (RU)

Стенд для замера того, насколько прерываемые вычисления мешают браузеру рисовать кадры, и сравнения методов уступки потока.

MVP.

## Как запустить

```
npm install
npm run dev      # на localhost:4173
```

## Как пользоваться

Открыть страницу, нажать "Run", дождаться конца.
Прогон занимает несколько минут.

Результат - JSON протокола, содержит следующие метрики:

```ts
interface FrameMetrics {
  maxBlockingMs: number;
  totalBlockingMs: number;
  framesRendered: number;
  framesSkipped: number;
  framesExpected: number;
}
```

Исполнители по умолчанию:

- `reference` (синхронно, база для сравнения),
- `exhaust` (генератор, прокручиваемый до конца без уступок),
- `manual-chunked-20000` (ручная статичная нарезка по 20 000 точек через `setTimeout`),

Параметры прогона (сценарии, исполнители, сиды) лежат в `defaultConfig`
в `core/src/runner/run.ts`.

## Как добавить своего исполнителя

Свой способ уступать поток добавляется одним файлом и дальше замеряется наравне с контрольными уровнями, на тех же входных
данных, в том же случайном порядке блоков, с той же фоновой нагрузкой.

1. Завести файл в `core/src/executors/`, экспортирующий `Executor<Form.Generator>`
   (или `Executor<Form.Plain>`, если механизм не требует генератора):

```ts
import { Form, Level } from "../types";
import type { Executor } from "../types";

export const myExecutor: Executor<Form.Generator> = {
  id: "my-executor",
  level: Level.Evaluated,
  form: Form.Generator,
  run: async (implementation, input) => {
    const iterator = implementation(input);
    for (;;) {
      const step = iterator.next();
      if (step.done) return step.value;
      // the decision of when and how to yield the thread goes here
    }
  },
};
```

2. Добавить его в массив `executors` в `core/src/executors/index.ts`.

Требования к `run`: вернуть ровно тот результат, который дает реализация
сценария (по нему считается хеш и сверяется совпадение результата с
контрольным уровнем). `level: Level.Evaluated` отличает исследуемый
исполнитель от контрольных уровней 1–3 в протоколе.

Готовые примеры: `core/src/executors/scheduler.ts` (нарезка по бюджету
непрерывной работы, уступка через `scheduler.yield` или `setTimeout`),
`core/src/executors/manual-chunked.ts` (статичная нарезка по числу точек).

## Что дальше

- **Сценарии S1, S3, S4, S5.** Сейчас есть только 1 сценарий (фильтр по таблице со сверткой по группам).
  Добавляются в `core/src/scenarios/index.ts`, остального кода не касаются.
- **Автоматическая агрегация.** `results/analysis/` пуст. Там будет обработка протокола прогонов.
- **Выбор уровня нагрузки.**
- **Драйвер.** Отдельный слой `driver/` на Playwright: запуск, перезагрузка
  между блоками, троттлинг процессора, инъекция ввода. Без него не измеряется
  задержка реакции на ввод (событие из кода страницы ждет тот же заблокированный
  поток и всегда дает ноль) и не различаются конфигурации, отличающиеся
  единицами миллисекунд.
- **UI, низкий приоритет.**
