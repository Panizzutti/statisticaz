"""Optional independent reference values for the two count distributions."""
import numpy as np
from scipy.special import gammainc, gammaincc, logsumexp, gammaln
from scipy.optimize import brentq, root


def check(mu, variance):
    k = np.arange(400)
    def gamma_difference(theta):
        # Integrated gamma survival evaluated independently with SciPy.
        j = np.arange(1, len(k) + 1)
        z = mu / theta
        s = mu * gammaincc(j / theta, z) + j * gammainc(1 + j / theta, z)
        return -np.diff(np.r_[-1., 0., s], n=2)

    def cmp(logpars):
        loglam, lognu = logpars
        l = k * loglam - np.exp(lognu) * gammaln(k + 1)
        return np.exp(l - logsumexp(l))

    def moments(p):
        return np.array([p @ k, p @ ((k - mu) ** 2)])

    theta = brentq(lambda z: moments(gamma_difference(z))[1] - variance, .0001, 50)
    fit = root(lambda pars: moments(cmp(pars)) - [mu, variance], [np.log(mu), 0])
    assert fit.success
    g, c = gamma_difference(theta), cmp(fit.x)
    for p in (g, c):
        np.testing.assert_allclose(moments(p), [mu, variance], atol=1e-8, rtol=1e-9)
        assert abs(sum(p) - 1) < 1e-11
    print(f'Mean {mu}, variance {variance} | GD θ {theta:.9g} | CMP λ,ν {np.exp(fit.x)}')
    return np.array([p[2:7].sum() for p in (g, c)])


if __name__ == '__main__':
    areas = check(4, 10)
    print('P(2 <= X <= 6)', areas)
    np.testing.assert_allclose(areas, [.554214, .565309], atol=5e-7, rtol=0)
    check(6.1, 8.6)
    check(5.4, 1)
    check(4, 4)
