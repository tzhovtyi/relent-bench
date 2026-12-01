# relent-bench

A bench for measuring how much interruptible computations prevent the browser
from rendering frames, and for comparing methods of yielding the main thread.

MVP.

_[Русская версия ниже](#relent-bench-ru)._

## How to run

```
npm install
npm run dev      # on localhost:4173
```

## How to use

Open the page, type a run label, press the button of the scenario to run and
wait for the run to finish. A run takes several minutes. The label names a
series of runs rather than a single one: with no driver, blocks are isolated by reloading the page by hand, so one
series of measurements is usually several protocols. It becomes a path
segment, so keep it to letters, digits, dots and dashes.

When the dev server is running, the protocol is written to
`results/raw/<label>/protocol-<run-id>.json` and is never overwritten; opening
the page in any other way downloads the same file instead, to be moved under
`results/raw/` by hand. The page itself shows medians over the repeats as a
sanity check, not as the analysis of the run.

The protocol is a JSON document that holds the following metrics for every
repeat, and, next to the repeats of every block, their median under `medians`:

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

The frame budget is not a constant in the code. Before the matrix starts,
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

The protocol stores these values without further processing. Neither subtraction
of the background load measured at level 0 nor normalisation against the
`reference` level is applied here; both belong to `results/analysis/`, so that a
change of formula does not require the matrix to be run again.

## How results are aggregated

The protocol holds raw per-repeat metrics and the median of each metric per
block; the load correction, the ratios, the intervals and the verdicts are
computed afterwards by `results/analysis/`, which reads a series directory and
never writes into it apart from its own summary:

```
npm run analyze -- results/raw/<label>          # tables to stdout
npm run analyze -- results/raw/<label> --json   # the aggregate itself
```

Both forms write `results/raw/<label>/summary.json`. The aggregate is
self-contained — it carries the configuration, the calibration, the measured
frame interval, the environment and the list of pooled runs — so that a table
quoted elsewhere can be checked against one file.

Before pooling repeats from several protocols, the series is checked for
homogeneity: schema version, configuration apart from the order seed and the
list of scenarios, browser signature (version numbers truncated to their major
part) and the measured frame interval `T`, which may differ by no more than the
share allowed for its own interquartile range. Pooling runs recorded at 60 and
at 120 Hz would scale every frame metric and would not show up in any single
number of the aggregate, so a mismatch aborts the analysis and names the field
that differs. The list of scenarios is left out of that check because the matrix
is split into independent runs per scenario: every scenario is aggregated over
the protocols that contain it, with its own calibration and its own level 0, and
repeats of different scenarios are never pooled.

For every metric the aggregate reports the number of repeats, the median, the
quartiles, the extremes and a percentile bootstrap interval of the median, along
with the median of each pooled run separately so that drift between runs stays
visible. Means and standard deviations are not reported: the blocking metrics
have a heavy right tail, and a garbage collection pause moves the mean while
leaving the median in place. The bootstrap is driven by `mulberry32` from a
fixed seed, so re-running the analysis reproduces the intervals exactly. The
medians stored in the protocol are not read back: the median of a pooled series
is not a function of the medians of its runs.

Two quantities are derived per repeat rather than per median, since the interval
is built from the distribution: the load correction `r0 * durationMs / T`,
subtracted from `totalBlockingMs`, where `r0` is the median blocking per frame
of the level 0 block of the same scenario; and the share of skipped frames. The
ratio to `reference` is a ratio of medians, with its interval obtained by
resampling both blocks inside each bootstrap iteration.

Each variant is then compared with `reference` by the threshold rule: the
difference counts as meaningful when the two median intervals are disjoint and
the difference of the medians exceeds an extra threshold — 2 % of the median
duration of `reference` for the total time, and the greater of the level 0 noise
floor and `T` for the blocking metrics. The rule is not transitive, so pairs for
which it does not hold are reported without a verdict rather than ordered.

Blocks whose hash does not reproduce the hash obtained by `reference` on the
same input seed are marked `excluded` and left out of the tables, but are not
removed from the protocol. Run quality — the interquartile range of the frame
interval against 10 % of `T`, and the measured load share against the
calibration tolerance — is printed with its thresholds and verdicts, but no
series is discarded automatically: that decision belongs to the author and is
argued in the text.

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

- **Scenarios S1, S3, S4 and S5.** At present a single scenario is implemented,
  a table filter with a fold over groups. Further scenarios are added in
  `core/src/scenarios/index.ts` and require no changes to the rest of the code.
- **Choice of the load level.**
- **Driver.** A separate `driver/` layer built on Playwright, responsible for
  startup, reloading between blocks, CPU throttling and input injection. Until it
  exists, input response latency cannot be measured, since an event originating
  in page code waits on the same blocked thread and always gives zero, and
  configurations differing by single milliseconds cannot be distinguished.
- **User interface, low priority.**

---

<a id="relent-bench-ru"></a>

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

Открыть страницу, ввести метку прогона, нажать кнопку нужного сценария и
дождаться конца прогона. Прогон занимает несколько минут. Метка именует серию
прогонов, а не отдельный прогон: без драйвера изоляция блоков выполняется перезагрузкой страницы вручную,
поэтому одна серия измерений обычно складывается из нескольких протоколов. Метка
служит элементом пути, поэтому в ней допустимы только буквы, цифры, точки и
дефисы.

При запущенном сервере разработки протокол записывается в
`results/raw/<метка>/protocol-<идентификатор>.json` и никогда не перезаписывается;
при открытии страницы любым другим способом тот же файл скачивается и
переносится в `results/raw/` вручную. Сама страница показывает медианы по
повторам как проверку осмысленности, а не как анализ прогона.

Протокол — документ в формате JSON, содержащий следующие метрики по каждому
повтору, а рядом с повторами каждого блока — их медиану в поле `medians`:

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

Бюджет кадра не задан в коде константой. Перед началом матрицы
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

Протокол сохраняет эти значения без дальнейшей обработки. Ни вычитание фоновой
нагрузки, измеренной на уровне 0, ни нормировка на уровень `reference` здесь не
выполняются; и то и другое относится к `results/analysis/`, чтобы правка формулы
не требовала повторного прогона матрицы.

## Как агрегируются результаты

Протокол содержит сырые метрики по каждому повтору и медиану каждой величины по
блоку; поправка на нагрузку, отношения, интервалы и вердикты считаются после
прогона кодом `results/analysis/`, который читает каталог серии и не пишет в
него ничего, кроме собственного агрегата:

```
npm run analyze -- results/raw/<метка>          # таблицы в стандартный вывод
npm run analyze -- results/raw/<метка> --json   # сам агрегат
```

Обе формы записывают `results/raw/<метка>/summary.json`. Агрегат
самодостаточен — он несет конфигурацию, калибровку, измеренный интервал кадра,
среду и перечень объединенных прогонов, — поэтому вынесенная куда-либо таблица
проверяется по одному файлу.

Перед объединением повторов из нескольких протоколов серия проверяется на
однородность: версия схемы, конфигурация кроме зерна рандомизации порядка и
перечня сценариев, подпись браузера (номера версий усечены до старшей части) и
измеренный интервал кадра `T`, расхождение которого не должно превышать доли,
допустимой для его же межквартильного размаха. Объединение прогонов, записанных
при 60 и при 120 Гц, кратно исказило бы все кадровые метрики и не обнаружилось
бы ни по одному отдельному числу агрегата, поэтому расхождение прерывает анализ
с указанием разошедшегося поля. Перечень сценариев из сверки исключен, поскольку
матрица разбивается на независимые прогоны по сценариям: каждый сценарий
агрегируется по тем протоколам, которые его содержат, со своей калибровкой и
своим уровнем 0, а повторы разных сценариев между собой не объединяются.

По каждой метрике агрегат приводит число повторов, медиану, квартили, крайние
значения и перцентильный интервал медианы, полученный бутстрэпом, а также
медиану каждого объединенного прогона в отдельности, чтобы дрейф между
прогонами оставался виден. Среднее и среднеквадратичное отклонение не
приводятся: у метрик блокирования тяжелый правый хвост, и пауза сборки мусора
смещает среднее, оставляя медиану на месте. Бутстрэп порождается `mulberry32` от
фиксированного зерна, поэтому повторный запуск анализа воспроизводит интервалы в
точности. Записанные в протокол медианы при этом не читаются: медиана
объединенной серии не выражается через медианы ее прогонов.

Две величины выводятся по каждому повтору, а не по медиане, поскольку интервал
строится по распределению: поправка на нагрузку `r0 * durationMs / T`,
вычитаемая из `totalBlockingMs`, где `r0` — медианное блокирование на кадр в
блоке уровня 0 того же сценария; и доля пропущенных кадров. Отношение к
`reference` есть отношение медиан, а его интервал получается ресэмплированием
обоих блоков внутри каждой итерации бутстрэпа.

Затем каждый вариант сопоставляется с `reference` по пороговому правилу:
различие считается содержательным, когда интервалы медиан не пересекаются и
разность медиан превышает дополнительный порог — 2 % от медианного времени
`reference` для общего времени и наибольшее из шумового порога уровня 0 и `T`
для метрик блокирования. Правило нетранзитивно, поэтому пары, для которых оно не
выполняется, приводятся без вердикта, а не упорядочиваются.

Блоки, чей хеш не воспроизводит хеш, полученный `reference` на том же зерне
входа, помечаются `excluded` и в таблицы не включаются, но из протокола не
удаляются. Пригодность прогона — межквартильный размах интервала кадра против
10 % от `T` и измеренная доля нагрузки против допуска калибровки — печатается с
порогами и вердиктами, но ни одна серия не отбраковывается автоматически: это
решение принадлежит автору и обосновывается в тексте.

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

- **Сценарии S1, S3, S4 и S5.** Сейчас реализован один сценарий, фильтр по
  таблице со сверткой по группам. Остальные добавляются в
  `core/src/scenarios/index.ts` и не требуют изменений в остальном коде.
- **Выбор уровня нагрузки.**
- **Драйвер.** Отдельный слой `driver/` на Playwright, отвечающий за запуск,
  перезагрузку между блоками, троттлинг процессора и инъекцию ввода. Пока его
  нет, задержка реакции на ввод не измеряется, так как событие из кода страницы
  ждет тот же заблокированный поток и всегда дает ноль, а конфигурации,
  отличающиеся единицами миллисекунд, неразличимы.
- **Пользовательский интерфейс, низкий приоритет.**
