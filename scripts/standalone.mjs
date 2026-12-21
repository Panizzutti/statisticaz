import { readFileSync, writeFileSync } from 'node:fs'
const licenseLink = '    <link rel="license" href="./LICENSE.txt" />\n'
const html = readFileSync('dist/index.html', 'utf8').replace(licenseLink, '')
function data(file, type) {
  return 'data:' + type + ';base64,' + readFileSync('dist/' + file).toString('base64')
}
const mark = data('mark.svg', 'image/svg+xml')
const packages = [
  'react',
  'react-dom',
  'scheduler',
  'katex',
  'lucide-react',
  'fflate',
  'papaparse',
  'zod',
  '@fontsource-variable/inter',
  '@fontsource-variable/jetbrains-mono',
]
// The KaTeX fonts have a separate notice from the JavaScript package.
// Read the standard OFL text from the installed font package.
const ofl = readFileSync('node_modules/@fontsource-variable/inter/LICENSE', 'utf8')
const heading = 'SIL OPEN FONT LICENSE Version 1.1'
if (!ofl.includes(heading)) throw Error('Missing OFL 1.1 font notice')
const fontLicense = `KaTeX fonts
Copyright (c) 2009-2010, Design Science, Inc. (<www.mathjax.org>)
Copyright (c) 2014-2018 Khan Academy (<www.khanacademy.org>),
with Reserved Font Names KaTeX_AMS, KaTeX_Caligraphic, KaTeX_Fraktur, KaTeX_Main,
KaTeX_Math, KaTeX_SansSerif, KaTeX_Script, KaTeX_Size1, KaTeX_Size2, KaTeX_Size3,
KaTeX_Size4, KaTeX_Typewriter.

This Font Software is licensed under the SIL Open Font License, Version 1.1.

${ofl.slice(ofl.indexOf(heading))}`
const licenses = packages
  .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .concat(fontLicense)
  .join('\n\n')
const projectLicense = readFileSync('LICENSE', 'utf8')
writeFileSync('dist/LICENSE.txt', projectLicense)
writeFileSync('dist/ThirdPartyNotices.txt', licenses)
writeFileSync('dist/index.html', html.replace('  </head>', licenseLink + '  </head>'))
function notice(id, text) {
  return '<template id="' + id + '">' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</template>'
}
const standalone = html
  .replace(
    '</body>',
    () => notice('project-license', projectLicense) + notice('third-party-licenses', licenses) + '</body>',
  )
  .replaceAll('./mark.svg', mark)
  .replace(/<script type="module" crossorigin src="\.\/(assets\/.+?\.js)"><\/script>/, (_, path) => {
    const js = readFileSync('dist/' + path, 'utf8')
      .replaceAll('./mark.svg', mark)
      .replaceAll(/<\/script/gi, '<\\/script')
    return '<script type="module">' + js + '</script>'
  })
  .replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/.+?\.css)">/, (_, path) => {
    const css = readFileSync('dist/' + path, 'utf8').replace(
      /url\(\.\/([\w.-]+\.(woff2?|ttf))\)/g,
      (_, name, format) => 'url(' + data('assets/' + name, 'font/' + format) + ')',
    )
    return '<style>' + css + '</style>'
  })
if (!standalone.includes('<style>') || !standalone.includes('<script type="module">'))
  throw Error('Missing build assets')
writeFileSync('Statisticaz.html', standalone)
