# relent-bench

A bench for measuring how much interruptible computations prevent the browser
from rendering frames, and for comparing methods of yielding the main thread.

MVP.

## How to run

```
npm install
npm run dev      # on localhost:4173
```

## How to use

There are two ways to run the matrix, and both execute the same measuring code.
The page exposes one entry point that takes the configuration of a single block
of repeats and returns that block measured; the driver calls it once per page
load, and the page calls it in a loop.

Under the driver:

```
npm run drive -- --label=<run-label>
```

It starts the development server, launches Chromium with a visible window, and
runs one block per page load, reloading between blocks. `--scenario=S4` limits
the run to one scenario or to a comma-separated list of them, all five by
default; `--input-seed` and `--order-seed` override the seeds. Do not cover the
browser window and do not let the machine sleep while the run is going: Chromium
stops rendering a window it believes nobody is looking at, and the run then
measures nothing. The driver aborts with a message when a baseline block renders
far fewer frames than its duration allows, which is what that failure looks like.

By hand: open the page, type a run label, press the button of the scenario to run
and wait for the run to finish. A run takes several minutes. The whole matrix of
one scenario then runs in a single page load, so its blocks are not isolated from
each other unless the page is reloaded between them by hand, and one series of
measurements is then several protocols. The label names the series rather than a
single run. It becomes a path segment, so keep it to letters, digits, dots and
dashes.

The protocol records in `mode` which of the two produced it. The analysis refuses
to pool a `page` protocol with a `driver` one in the same series: the driver
isolates every block by a reload and a hand run does not, so their repeats are
not homogeneous.

When the dev server is running, the protocol is written to
`results/raw/<label>/protocol-<run-id>.json` and is never overwritten; opening
the page in any other way downloads the same file instead, to be moved under
`results/raw/` by hand. The page itself shows medians over the repeats as a
sanity check, not as the analysis of the run.

The protocol is a JSON document that holds the following metrics for every
repeat, and, next to the repeats of every block, their median under `medians`.
The frame interval and the load calibration sit in every block rather than once
per protocol, because under the driver each block runs on a freshly loaded page
and both numbers are measured on that page.

```ts
interface FrameMetrics {
  maxBlockingMs: number;
  totalBlockingMs: number;
  framesRendered: number;
  framesSkipped: number;
  framesExpected: number;
}
```

The executors enabled by default are:

- `reference`, which performs the computation synchronously and serves as the
  base for comparison;
- `exhaust`, a generator driven to completion without yielding;
- `manual-chunked-20000`, static chunking by 20,000 points through `setTimeout`.

The parameters of a run, namely the scenarios, the executors and the seeds, are
given by `defaultConfig` in `core/src/runner/run.ts`.

## How blocking time is measured

The frame budget is not a constant in the code. Before every block,
`probeFrameInterval` (`core/src/measure/frame-interval.ts`) requests 61
consecutive frames on an otherwise idle page, converts the timestamps into 60
intervals and takes their median as the frame interval `T`. A median is used
rather than a mean because a cold page always produces several long intervals,
and a mean would fold them into the budget. The same procedure also yields
`interquartileRangeMs`, the spread of the idle intervals, which is written to the
protocol so that the quietness of the machine during the run can be judged
afterwards. Since `T` is measured and not assumed, the same code gives 8.3 ms on
a 120 Hz display and 16.7 ms on a 60 Hz one.

Each repeat is then measured against this `T`. The relevant code is
`measureWhile` in `core/src/runner/block.ts` and `frameMetrics` in
`core/src/measure/metrics.ts`.

1. A frame log runs for the duration of the repeat. `performance.now()` is called
   as the first instruction of the `requestAnimationFrame` handler, so each entry
   records the moment at which the main thread became available again, rather
   than the `timestamp` argument supplied by the browser.
2. Two idle frames are allowed to pass before and after the measured action. The
   frame after the action is the one that reveals blocking, since a synchronous
   run produces no frame at all between the start and the stop of the log.
3. The log is restricted to the measured interval by `bracket`, which retains the
   last frame before the start and the first frame after the end. Selecting only
   the frames that fall inside the interval would report zero blocking in the
   worst case, because under full blocking no frame occurs inside the interval
   and the blocking itself lies between the two bracketing frames.
4. For every gap between consecutive frames, the amount by which the gap exceeds
   the budget is counted as blocking: `max(0, interval - T)`. `maxBlockingMs` is
   the largest of these values and `totalBlockingMs` their sum. `framesSkipped`
   accumulates `round(interval / T) - 1`, that is, the number of frames that fit
   within the gap and were not rendered. `framesExpected` equals
   `framesRendered + framesSkipped` by construction.

The background load is calibrated against the same `T` before every block.
`calibrateLoad` searches upward from 10 000 iterations in 5 % steps for the
smallest count whose timing reaches 30 % of `T`, and throws rather than returning
an approximation when it overshoots the tolerance or exhausts its steps. It
searches upward instead of stepping by the measured ratio because `busyLoop`
becomes about twelve times faster after its first call: a search that converges
in two or three samples measures the interpreted loop and picks a count that then
occupies 3.6 % of a frame rather than 30 %, which is what the earlier
ratio-driven search did. Measured directly in the load handler, the count the old
search chose took 0.1-0.3 ms per frame against the 2.6 ms it was calibrated to,
and the count the upward search chooses takes 2.4-2.6 ms.

The protocol stores these values without further processing. Neither subtraction
of the background load measured at level 0 nor normalisation against the
`reference` level is applied here; both belong to `results/analysis/`, so that a
change of formula does not require the matrix to be run again.

## How to add your own executor

A new method of yielding the thread is added as a single file, after which it is
measured on equal terms with the control levels: on the same input data, in the
same random order of blocks and under the same background load.

1. Create a file in `core/src/executors/` that exports an
   `Executor<Form.Generator>`, or an `Executor<Form.Plain>` if the mechanism does
   not require a generator:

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

`run` is required to return exactly the result produced by the scenario
implementation, because the hash is computed from that result and compared with
the hash obtained at the control level. The value `level: Level.Evaluated`
separates the executor under study from control levels 1-3 in the protocol.

Two existing executors can be taken as examples.
`core/src/executors/scheduler.ts` chunks the work by a budget of uninterrupted
execution and yields through `scheduler.yield` or `setTimeout`, whereas
`core/src/executors/manual-chunked.ts` chunks it by a fixed number of points.

## What's next

- **The load drifts above its target during a block.** With the calibrated count
  the load handler takes 2.4-2.6 ms on the first frames, matching the 30 % of `T`
  it was calibrated to, but its median over 120 frames is 3.4 ms, or 41 %. The
  protocol records the share measured at calibration time, so the drift does not
  show up in it.
- **Choice of the load level.**
- **Input response latency.** The driver does not inject events yet. Until it
  does, the metric cannot be collected, since an event originating in page code
  waits on the same blocked thread and always gives zero, and configurations
  differing by single milliseconds cannot be distinguished.
- **Forced garbage collection between repeats** and the launch flags that permit
  it, so that a full collection inside a measured window stops being
  indistinguishable from blocking.
- **CPU throttling, and runs in Firefox and WebKit** under the same driver.

---

# relent-bench (RU)

Стенд для измерения того, насколько прерываемые вычисления мешают браузеру
рисовать кадры, и для сравнения методов уступки основного потока.

MVP.

## Как запустить

```
npm install
npm run dev      # на localhost:4173
```

## Как пользоваться

Матрицу можно снять двумя способами, и оба исполняют один и тот же измерительный
код. Страница предоставляет единственную точку входа, принимающую конфигурацию
одного блока повторов и возвращающую этот блок измеренным; драйвер вызывает ее по
одному разу на загрузку страницы, а страница — в цикле.

Под драйвером:

```
npm run drive -- --label=<метка>
```

Он поднимает сервер разработки, запускает Chromium с видимым окном и выполняет по
одному блоку на загрузку страницы, перезагружая ее между блоками. `--scenario=S4`
ограничивает прогон одним сценарием или их перечнем через запятую, по умолчанию
берутся все пять; `--input-seed` и `--order-seed` переопределяют зерна. Пока
прогон идет, окно браузера нельзя закрывать другими окнами, а машину — усыплять:
Chromium прекращает отрисовку окна, в которое, по его мнению, никто не смотрит, и
прогон тогда ничего не измеряет. Драйвер прерывается с сообщением, если блок
уровня 0 отрисовал заметно меньше кадров, чем позволяет его длительность, — так
эта неисправность и выглядит.

Вручную: открыть страницу, ввести метку прогона, нажать кнопку нужного сценария и
дождаться конца прогона. Прогон занимает несколько минут. Вся матрица одного
сценария выполняется тогда за одну загрузку страницы, то есть ее блоки не
изолированы друг от друга, пока страница не перезагружена между ними вручную, и
одна серия измерений складывается из нескольких протоколов. Метка именует серию,
а не отдельный прогон. Метка служит элементом пути, поэтому в ней допустимы
только буквы, цифры, точки и дефисы.

Протокол фиксирует в поле `mode`, каким из двух способов он получен. Агрегация
отказывается объединять в одну серию протоколы `page` и `driver`: драйвер
изолирует каждый блок перезагрузкой, а ручной прогон — нет, поэтому их повторы
неоднородны.

При запущенном сервере разработки протокол записывается в
`results/raw/<метка>/protocol-<идентификатор>.json` и никогда не перезаписывается;
при открытии страницы любым другим способом тот же файл скачивается и
переносится в `results/raw/` вручную. Сама страница показывает медианы по
повторам как проверку осмысленности, а не как анализ прогона.

Протокол — документ в формате JSON, содержащий следующие метрики по каждому
повтору, а рядом с повторами каждого блока — их медиану в поле `medians`.
Интервал кадра и калибровка нагрузки лежат в каждом блоке, а не единожды в
протоколе: под драйвером каждый блок выполняется на свежезагруженной странице, и
оба числа измерены именно на ней.

```ts
interface FrameMetrics {
  maxBlockingMs: number;
  totalBlockingMs: number;
  framesRendered: number;
  framesSkipped: number;
  framesExpected: number;
}
```

По умолчанию включены следующие исполнители:

- `reference`, выполняющий вычисление синхронно и служащий базой для сравнения;
- `exhaust`, генератор, прокручиваемый до конца без уступок;
- `manual-chunked-20000`, статичная нарезка по 20 000 точек через `setTimeout`.

Параметры прогона, а именно сценарии, исполнители и зерна, заданы в
`defaultConfig` в `core/src/runner/run.ts`.

## Как измеряется время блокирования

Бюджет кадра не задан в коде константой. Перед каждым блоком
`probeFrameInterval` (`core/src/measure/frame-interval.ts`) запрашивает 61 кадр
подряд на простаивающей странице, переводит метки времени в 60 интервалов и
берет их медиану как интервал кадра `T`. Медиана используется вместо среднего
потому, что холодная страница всегда дает несколько длинных интервалов, и
среднее внесло бы их в бюджет. Та же процедура дает `interquartileRangeMs`,
разброс интервалов в покое, который пишется в протокол, чтобы впоследствии можно
было судить, насколько тихой была машина во время прогона. Поскольку `T`
измеряется, а не предполагается, один и тот же код дает 8,3 мс на дисплее 120 Гц
и 16,7 мс на дисплее 60 Гц.

Каждый повтор затем измеряется относительно этого `T`. Соответствующий код
находится в `measureWhile` (`core/src/runner/block.ts`) и `frameMetrics`
(`core/src/measure/metrics.ts`).

1. Журнал кадров работает на протяжении всего повтора. `performance.now()`
   вызывается первой инструкцией обработчика `requestAnimationFrame`, поэтому
   каждая запись фиксирует момент, в который основной поток снова стал доступен,
   а не аргумент `timestamp`, переданный браузером.
2. До и после измеряемого действия пропускается по два холостых кадра. Блокирование
   обнаруживает кадр после действия, поскольку синхронный прогон не дает ни
   одного кадра между запуском и остановкой журнала.
3. Журнал ограничивается измеряемым интервалом функцией `bracket`, которая
   сохраняет последний кадр до начала и первый кадр после конца. Отбор только
   тех кадров, которые попадают внутрь интервала, в худшем случае дал бы нулевое
   блокирование: при полном блокировании внутри интервала кадров нет вовсе, а
   само блокирование лежит между двумя обрамляющими кадрами.
4. В каждом промежутке между соседними кадрами блокированием считается та часть,
   на которую промежуток превышает бюджет: `max(0, интервал - T)`.
   `maxBlockingMs` есть наибольшее из этих значений, `totalBlockingMs` их сумма.
   `framesSkipped` накапливает `round(интервал / T) - 1`, то есть число кадров,
   уложившихся в промежуток и не отрисованных. `framesExpected` по построению
   равно `framesRendered + framesSkipped`.

Фоновая нагрузка калибруется по тому же `T` перед каждым блоком. `calibrateLoad`
ищет снизу, от 10 000 итераций шагом 5 %, наименьшее число итераций, замер
которого достигает 30 % от `T`, и бросает ошибку, а не возвращает приближение,
если допуск превышен или шаги исчерпаны. Поиск ведется снизу, а не шагом по
измеренному отношению, потому что `busyLoop` после первого вызова становится
примерно в двенадцать раз быстрее: поиск, сходящийся за два-три замера, замеряет
интерпретируемый цикл и выбирает число итераций, которое затем занимает 3,6 %
кадра вместо 30 %, — именно так вел себя прежний поиск по отношению. По прямому
замеру в обработчике нагрузки число, выбранное прежним поиском, занимало 0,1—0,3
мс на кадр против 2,6 мс, на которые оно калибровалось, а число, выбираемое
поиском снизу, занимает 2,4—2,6 мс.

Протокол сохраняет эти значения без дальнейшей обработки. Ни вычитание фоновой
нагрузки, измеренной на уровне 0, ни нормировка на уровень `reference` здесь не
выполняются; и то и другое относится к `results/analysis/`, чтобы правка формулы
не требовала повторного прогона матрицы.

## Как добавить своего исполнителя

Новый способ уступать поток добавляется одним файлом, после чего замеряется
наравне с контрольными уровнями: на тех же входных данных, в том же случайном
порядке блоков и с той же фоновой нагрузкой.

1. Завести файл в `core/src/executors/`, экспортирующий
   `Executor<Form.Generator>` или `Executor<Form.Plain>`, если механизм не
   требует генератора:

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

От `run` требуется вернуть ровно тот результат, который дает реализация
сценария, поскольку по этому результату считается хеш и сверяется с хешем,
полученным на контрольном уровне. Значение `level: Level.Evaluated` отличает
исследуемый исполнитель от контрольных уровней 1–3 в протоколе.

В качестве примеров можно взять два имеющихся исполнителя.
`core/src/executors/scheduler.ts` нарезает работу по бюджету непрерывного
исполнения и уступает поток через `scheduler.yield` или `setTimeout`, а
`core/src/executors/manual-chunked.ts` нарезает ее по фиксированному числу
точек.

## Что дальше

- **Нагрузка уходит выше цели в течение блока.** С выбранным числом итераций
  обработчик нагрузки занимает 2,4—2,6 мс на первых кадрах, то есть ровно те 30 %
  от `T`, на которые калибровался, но его медиана по 120 кадрам составляет 3,4 мс,
  или 41 %. В протокол попадает доля, измеренная в момент калибровки, поэтому
  этого расхождения в нем не видно.
- **Выбор уровня нагрузки.**
- **Задержка реакции на ввод.** Драйвер пока не порождает события. Пока он их не
  порождает, метрика не собирается, так как событие из кода страницы ждет тот же
  заблокированный поток и всегда дает ноль, а конфигурации, отличающиеся
  единицами миллисекунд, неразличимы.
- **Принудительная сборка мусора между повторами** и флаги запуска, ее
  открывающие, чтобы полная сборка внутри измеряемого окна перестала быть
  неотличимой от блокирования.
- **Троттлинг процессора и прогоны в Firefox и WebKit** тем же драйвером.
- **Пользовательский интерфейс, низкий приоритет.**
