import { expect } from 'chai'
import ts from 'typescript'
import { create, type TsProgramLike } from '../src/index'

const BT = String.fromCharCode(96)

function hostFor(files: Record<string, string>): ts.LanguageServiceHost {
  const options: ts.CompilerOptions = { strict: true, target: ts.ScriptTarget.ES2020 }
  return {
    getCompilationSettings: () => options,
    getScriptFileNames: () => Object.keys(files),
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      if (files[f] !== undefined) return ts.ScriptSnapshot.fromString(files[f])
      if (ts.sys.fileExists(f)) {
        const text = ts.sys.readFile(f)
        if (text !== undefined) return ts.ScriptSnapshot.fromString(text)
      }
      return undefined
    },
    getCurrentDirectory: () => '',
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => files[f] !== undefined || ts.sys.fileExists(f),
    readFile: (f) => files[f] ?? ts.sys.readFile(f),
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  }
}

describe('lq-editor program-backed checking', () => {
  it('diagnoses u.nam with the runtime-identical message via a real program', () => {
    const src = [
      'import { lq } from "@linq.ts/lq"',
      'interface User { name: string; age: number }',
      'declare const users: User[]',
      `const q = lq${BT}from u in \${users} where u.nam != 'x' select u${BT}`,
    ].join('\n')
    const ls = ts.createLanguageService(hostFor({ '/f.ts': src }))
    const program = ls.getProgram() as unknown as TsProgramLike
    const base = { getSemanticDiagnostics: () => [] as unknown[] }
    const svc = create({
      languageService: base,
      languageServiceHost: { readFile: (f: string) => (f === '/f.ts' ? src : undefined) },
      project: {
        getCompilerOptions: () => ({ plugins: [] }),
        getLanguageService: () => ({ getProgram: () => program }),
      },
    })
    const diags = svc.getSemanticDiagnostics?.('/f.ts') as Array<{ messageText: string }>
    expect(diags.map((d) => d.messageText).join('\n')).to.match(/unknown range variable 'u\.nam'/)
  })
  it('flags u.age vs string mismatch and stays silent for placeholders', () => {
    const bad = [
      'interface User { name: string; age: number }',
      'declare const users: User[]',
      `const q = lq${BT}from u in \${users} where u.age != 'Finance' select u${BT}`,
    ].join('\n')
    const clean = bad.replace("'Finance'", '${threshold}')
    for (const [src, want] of [[bad, /type mismatch: number vs string/], [clean, null]] as const) {
      const ls = ts.createLanguageService(hostFor({ '/f.ts': src }))
      const program = ls.getProgram() as unknown as TsProgramLike
      const svc = create({
        languageService: { getSemanticDiagnostics: () => [] as unknown[] },
        languageServiceHost: { readFile: (f: string) => (f === '/f.ts' ? src : undefined) },
        project: {
          getCompilerOptions: () => ({ plugins: [] }),
          getLanguageService: () => ({ getProgram: () => program }),
        },
      })
      const diags = svc.getSemanticDiagnostics?.('/f.ts') as Array<{ messageText: string }>
      const text = diags.map((d) => d.messageText).join('\n')
      if (want) expect(text, src).to.match(want)
      else expect(text, src).to.equal('')
    }
  })
})
