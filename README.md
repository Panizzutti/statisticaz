# Statisticaz

**Try it live → [panizzutti.github.io/statisticaz](https://panizzutti.github.io/statisticaz/)** · [Offline HTML](Statisticaz.html) · [MIT license](LICENSE)

Statisticaz is an interactive statistics calculator. Define a random variable from a formula, fit its parameters to a mean and variance, or combine it with other variables. Drag a cutoff to compare the same event across distributions.

[![Poisson, Conway–Maxwell–Poisson and GammaDiffPoisson at mean 4](docs/variables.png)](https://panizzutti.github.io/statisticaz/)

Calculations run in the browser. The app saves your projects on your device. To work offline, download `Statisticaz.html` using GitHub’s **Download raw file** button and open it in Chrome. The file includes the interface, fonts, math engines and workers.

## Define a random variable

Open **Variables → Edit all** and enter one definition per line. **Show rows** switches back to the formatted view. Edit a number or drag its slider to update every dependent law. Click a variable to focus it, or use the eye beside another variable to overlay it. The comparison uses the same event for all visible laws.

Click **Min** or **Max** to edit a slider range. Press Enter to save it or Escape to cancel. The circular arrow restores the automatic range. Custom ranges stay with the project.

### Give a PDF a name

Choose **Add → Named PDF** to enter a weight and its support, or type the following in **Edit all**.

```text
shape = 2
D = PDF(x^shape, 0, 1)
X ~ D
Y ~ D
D.cdf(0.5)
D.mean()
```

Statisticaz normalizes the weight once. With the initial shape, the density is 3x² on [0, 1], the CDF at 0.5 is 0.125 and the mean is 0.75. X and Y are independent draws from D. Use `Y = X` to reuse the same draw. Change `shape` to update all dependent expressions.

Type `D.` to see methods, or `X ~ ` to see available distributions. Arrow keys move through suggestions, Tab or Enter inserts one, and Escape closes the list. Ctrl+Space opens it on demand. The editor highlights the current argument as you type.

You can also write `weight(t) = t^shape` followed by `D = PDF(weight, 0, 1)`. Use `D(x)` or `D.pdf(x)` for the normalized density in a new formula such as `B = PDF(D(x)^2, 0, 1)`. For integer outcomes, try `W = PMF(k, 1, 6)` and `W.pmf(3)`.

### Compare count distributions

New projects open with Poisson selected. All three count distributions share the mean `m`. The variance slider `v` controls CMP and GammaDiffPoisson. Poisson always has variance `m`. Set both sliders to 4 to see all three distributions coincide.

```text
m = 4
v = 10
X ~ Poisson(m)
Y ~ CMPmv(m, v)
Z ~ GammaDiffPoissonMV(m, v)
```

Choose CMP, GammaDiffPoisson or HCount, then select **Parameters** above the chart to switch coordinates or choose any two preceding numerical controls for the mean and variance. You can also enter native parameters directly on a line.

| Definition                            | Meaning                                                                            |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `X ~ GammaDiffPoisson(lambda, theta)` | GammaDiffPoisson with mean λ and dispersion θ                                      |
| `X ~ CMP(lambda, nu)`                 | Conway–Maxwell–Poisson with masses proportional to λᵏ/(k!)^ν                       |
| `X ~ GammaDiffPoissonMV(m,v)`         | Hold the mean at m and solve for θ                                                 |
| `X ~ CMPmv(m,v)`                      | Solve for log λ and ν at the requested moments                                     |
| `X ~ HCount(a,t)`                     | Unimodal counts with rate a and dispersion t                                       |
| `X ~ HCountMV(m,v)`                   | Solve for a and t at the requested mean and variance                               |
| `X ~ NormalMV(m,v)`                   | Normal with mean m and variance v                                                  |
| `Y = moments(X,m,v)`                  | Shift and scale X, preserving shared draws. This can move counts off the integers. |

For GammaDiffPoisson, let S₀ = 0 and Sₖ = λ Q(k/θ, λ/θ) + k P(1+k/θ, λ/θ) for k ≥ 1. P and Q are the lower and upper regularized incomplete gamma functions. The survival probability above k is Sₖ₊₁ − Sₖ. At θ = 1 the law is Poisson. At θ = ½ its variance is λ/2 + (1 − exp(−4λ))/8.

For counts with mean m, put r = m − floor(m). The minimum variance r(1−r) gives the two-point limit on the neighboring integers, or a point mass for integer m. CMP has a maximum variance m(1+m) at ν = 0. GammaDiffPoisson and HCount can exceed it. The calculator reports a line-specific error for invalid parameters and keeps independent definitions available.

The MV suffix also works with Gamma, Beta, LogNormal, Uniform, Laplace, Logistic and Gumbel. Without MV, Normal takes a standard deviation and Gamma takes shape and scale.

### HCount beyond the CMP limit

[Open the HCount comparison](https://panizzutti.github.io/statisticaz/#example=hcount) or select **Variables → Examples → HCount beyond the CMP limit**. At mean 5.4, CMP reaches a maximum variance of 34.56. Try typing 15, 50 and 1000 into the variance field to compare HCount and GammaDiffPoisson. The **Log** button shows small probabilities as points on a logarithmic axis. It turns on automatically for wide count plots with a dominant peak.

HCount is the calculator's name for a unimodal count law with no upper variance bound at a fixed positive mean. Starting at k = 0, the probabilities satisfy

$$
(k+1)p_{k+1}=a H(tk)p_k, \qquad H(x)=\frac{x}{1-e^{-x}}, \quad H(0)=1.
$$

Use a > 0 and a·t < 1. Negative t gives underdispersion, t = 0 gives Poisson with mean a, and positive t gives overdispersion. The moment solver checks both targets. For long tails the calculator sums the remaining logarithmic series numerically. Extreme parameters can exceed floating-point precision.

You can name the distribution, draw from it and query it directly.

```text
D = HCountMV(5.4, 50)
X ~ D
D.pmf(0)
D.variance()
```

Here the most likely count is 1 and the probability of zero is about 0.141228.

## Create and reuse a family

```text
Power(t) = Density(x^t, 0, 1)
X ~ Power(2)
Y ~ Power(5)
Z = X^2
P(Z <= 0.25)
E(X)
Var(Y)
Q(X, 0.95)
```

The example gives P(Z ≤ 0.25) = 0.125 and E(X) = 0.75. A family definition wraps one distribution constructor and accepts up to twelve named parameters. Use distinct names for the parameters and the local formula variable. The editor evaluates a numeric expression language with arithmetic, comparisons, functions such as `if(condition, yes, no)`, `gammaP`, `gammaQ`, `logGamma` and `logFactorial`, and comments starting with #.

| Constructor                         | Input                                                           |
| ----------------------------------- | --------------------------------------------------------------- |
| `Density(exp(-abs(x)), -inf, inf)`  | A nonnegative continuous weight. Normalization is automatic.    |
| `PMF(k^2, 1, 6)`                    | Weights on a finite range of integers, including both endpoints |
| `Discrete([-2, 0.5, 2], [1, 3, 1])` | Arbitrary real points and relative weights                      |
| `CDF(x^2, 0, 1)`                    | A continuous cumulative distribution over the stated range      |
| `Quantile(sqrt(p))`                 | A quantile function of p on [0, 1]                              |

### Rebuild GammaDiffPoisson by editing S

```text
m = 5.4
theta = 0.5
S(j) = if(j <= 0, j, m*gammaQ(j/theta,m/theta) + j*gammaP(j/theta+1,m/theta))
X ~ PMF(max(0, 2*S(k)-S(k+1)-S(k-1)), 0, 40)
Y ~ GammaDiffPoisson(m,theta)
Var(X)
Var(Y)
```

Here X takes second differences on a finite range and clips negative roundoff to zero. Y uses the full count law and evaluates the tails with more stable differences. When changing parameters, increase the finite bound if it cuts into the upper tail. Both variances are approximately 2.825 at these settings.

### Fit a formula to two moments

Use local parameters a and b. The arguments after the weight formula are lower bound, upper bound, mean, variance and two starting guesses.

```text
X ~ FitDensity(x^(a-1)*(1-x)^(b-1), 0, 1, 0.4, 0.04, 1, 1)
Y ~ FitPMF(exp(a*k-b*logFactorial(k)), 0, 60, 4, 10, 1, 1)
```

The first fit recovers a = 2 and b = 3. The second fits a finite approximation of CMP, with a = log λ and b = ν. Both require finite bounds and valid nonnegative starting weights. FitPMF accepts 3 to 4,096 integers. This is a local numerical solve. Multiple roots can exist, and a difficult fit may require different starting values. The solver checks local identifiability and recomputes the target moments with the resulting law.

### Dependence and numerical methods

```text
X ~ Normal(0, 1)
Y ~ Normal(X, 0.5)
Z = Y - X
P(Y > 0 | X > 0)
corr(X, Y)
```

A new law uses its own random stream. A reference to an existing variable reuses the same draw. Conditional parameters are supported for selected families. Expressions such as `X + X`, `X^2`, `mixture(X,Y,0.3)` and `truncate(X,0,2)` retain analytical or numerical laws where available. Other transformations, conditional queries and sample correlations use reproducible joint draws. **Calculation settings** controls the draw count and seed. The application labels estimates, and the interval calculator shows their Monte Carlo standard errors.

- The probability panel includes both endpoints for Between and uses the strict complement for Outside. Left and Right include the cutoff. The survival curve shows P(X > x). Use `pmf(X,k)`, `pdf(X,x)`, `cdf(X,x)` and `sf(X,x)` for point queries.
- Hover readouts use the plotted grid. Event probabilities and quantiles use the law or the original ordered draws. The view can crop tails or thin very dense plots. Empirical curves use a kernel density estimate with repeated values shown separately when detected.
- Numerical checks can miss narrow features. Undefined or unresolved statistics appear as a dash. Generic PMFs allow up to 50,000 weights. Count moment sums have a 50,000-term safety limit. The model accepts up to 64 definitions including intermediate expressions, 50,000 draws and 2 million stored values, subject to a work budget.
- The standalone calculator works offline. Dataset generation and bulk downloads can be handled in Python. The optional independent SciPy verification is in `tests/check_moments.py`.

## Other workspaces

- **Distributions** has 24 named families. Compare tails, invert a probability, inspect formulas, or add a configured law to Variables.
- **Graphing** supports sliders, lists, implicit and parametric curves, polar plots and rotatable 3D surfaces. Calculus runs on demand. Symbolic differentiation covers supported elementary operations. Symbolic antiderivatives cover polynomials through degree 32. Numerical mode uses central differences or Simpson integration.
- **Data & tests** accepts pasted observations and CSV or TSV files, up to 40 columns and 100,000 cells. Explore distribution fits, regressions, residuals, confidence intervals, hypothesis tests, bootstrap and three conjugate Bayesian updates. New projects include an illustrative table.

## Save and reopen

The project menu supports named projects, duplication and JSON backup and restore. Autosave uses IndexedDB in the current browser and location. Moving the HTML file, switching browsers, clearing site data or using private browsing can make earlier saves unavailable. Use **Project menu → Save a copy as JSON** to keep an independent copy. Importing creates a new local project.

Supported earlier model documents with schema 1.0 or 1.1 open as variable definitions. This preserves the source relationships and seed. The random streams differ from the earlier native implementation. Local model copies belong in the ignored `local-projects/` directory, separate from the distributable app.

## Development

Use Node 24 and run these commands from this directory.

```sh
npm ci
npm run dev
npm run build
npm test
npm run test:browser
npm run screens
```

The development server binds to 127.0.0.1 on port 5187. The build writes `dist/` and regenerates `Statisticaz.html`. Run the Chrome checks against the rebuilt file before publishing. The `gh-pages` branch serves the contents of `dist/`. Generated test outputs stay under `artifacts/`. To verify imports with your own earlier model documents, run `node tests/legacy.mjs path/to/model.json`. The browser tests use the installed Chrome channel in isolated profiles.

The application uses original graphing, probability and model code. The public [Desmos statistics guide](https://help.desmos.com/hc/en-us/articles/4405633253389-Statistics), [distribution interactions](https://help.desmos.com/hc/en-us/articles/360022401451-Probability-Distributions) and [GeoGebra suite overview](https://www.geogebra.org/m/etg2rk8j) informed the feature selection.

## License

Statisticaz is available under the [MIT license](LICENSE). Bundled libraries and fonts keep their [own licenses](https://panizzutti.github.io/statisticaz/ThirdPartyNotices.txt). The offline HTML includes both the project license and third-party notices.
