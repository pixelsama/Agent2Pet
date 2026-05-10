#!/usr/bin/env node

import { runAgentPetCli } from '../src/cli/agent-pet-cli.mjs'

const exitCode = await runAgentPetCli(process.argv.slice(2), {
  env: process.env,
})

process.exitCode = exitCode
