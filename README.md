# Minecraft MCP Server

<a href="https://github.com/yuniko-software/minecraft-mcp-server/actions">
  <img alt="CI" src="https://github.com/yuniko-software/minecraft-mcp-server/actions/workflows/build.yml/badge.svg">
</a>
<a href="https://github.com/yuniko-software">
  <img alt="Contribution Welcome" src="https://img.shields.io/badge/Contribution-Welcome-blue">
</a>
<a href="https://github.com/yuniko-software/minecraft-mcp-server/releases/latest">
  <img alt="Latest Release" src="https://img.shields.io/github/v/release/yuniko-software/minecraft-mcp-server?label=Latest%20Release">
</a>

<img width="2063" height="757" alt="image" src="https://github.com/user-attachments/assets/3f0f0438-f079-4226-90bd-87b9e1311d19" />

___

> [!IMPORTANT]
> Currently supports Minecraft version 1.21.11. Newer versions may not work with this MCP server, but we will add support as soon as possible.

https://github.com/user-attachments/assets/6f17f329-3991-4bc7-badd-7cde9aacb92f

A Minecraft bot powered by large language models and [Mineflayer API](https://github.com/PrismarineJS/mineflayer). This bot uses the [Model Context Protocol](https://github.com/modelcontextprotocol) (MCP) to enable Claude and other supported models to control a Minecraft character.

<a href="https://glama.ai/mcp/servers/@yuniko-software/minecraft-mcp-server">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@yuniko-software/minecraft-mcp-server/badge" alt="mcp-minecraft MCP server" />
</a>

## Prerequisites

- Git
- Node.js (>= 20.10.0)
- A running Minecraft game (the setup below was tested with Minecraft 1.21.8 Java Edition included in Microsoft Game Pass)
- An MCP-compatible client. Claude Desktop will be used as an example, but other MCP clients are also supported

## Getting started

This bot is designed to be used with Claude Desktop through the Model Context Protocol (MCP).

### Run Minecraft

Create a singleplayer world and open it to LAN (`ESC -> Open to LAN`). Bot will try to connect using port `25565` and hostname `localhost`. These parameters could be configured in `claude_desktop_config.json` on a next step. 

### MCP Configuration

Make sure that [Claude Desktop](https://claude.ai/download) is installed. Open `File -> Settings -> Developer -> Edit Config`. It should open installation directory. Find file with a name `claude_desktop_config.json` and insert the following code:

```json
{
  "mcpServers": {
    "minecraft": {
      "command": "npx",
      "args": [
        "-y",
        "github:yuniko-software/minecraft-mcp-server",
        "--host",
        "localhost",
        "--port",
        "25565",
        "--username",
        "ClaudeBot"
      ]
    }
  }
}
```

Double-check that right `--port` and `--host` parameters were used. Make sure to completely reboot the Claude Desktop application (should be closed in OS tray). 

## Running

Make sure Minecraft game is running and the world is opened to LAN. Then start Claude Desktop application and the bot should join the game. 

**It could take some time for Claude Desktop to boot the MCP server**. The marker that the server has booted successfully:

<img width="885" height="670" alt="image" src="https://github.com/user-attachments/assets/ccbb42f8-6544-462c-8ac1-8af13ddfcddd" />

You can give bot any commands through any active Claude Desktop chat. You can also upload images of buildings and ask bot to build them 😁

Don't forget to mention that bot should do something in Minecraft in your prompt. Because saying this is a trigger to run MCP server. It will ask for your permissions.

Using Claude Sonnet could give you some interesting results. The bot-agent would be really smart 🫡

Example usage: [shared Claude chat](https://claude.ai/share/535d5f69-f102-4cdb-9801-f74ea5709c0b)

## Available Commands

Once connected to a Minecraft server, Claude can use these commands:

### Movement
- `get-position` - Get the current position of the bot
- `move-to-position` - Move to specific coordinates
- `look-at` - Make the bot look at specific coordinates
- `jump` - Make the bot jump
- `move-in-direction` - Move in a specific direction for a duration

### Flight
- `fly-to` - Make the bot fly directly to specific coordinates

### Inventory
- `list-inventory` - List all items in the bot's inventory
- `find-item` - Find a specific item in inventory
- `equip-item` - Equip a specific item
- `equip-best-armor` - Equip strictly higher-tier armor pieces already in inventory; refuses to change gear under poor survival conditions or near supported hostiles. Does not repair armor or compare enchantments.
- `check-held-tool-durability` - Inspect remaining durability for the held item when Minecraft item metadata exposes it.
- `replace-worn-held-tool` - At 20% durability or lower, replace a held pickaxe, axe, shovel or sword with a fresher same-family tool of equal or higher material tier. Keeps the old tool; refuses in unsafe conditions.

### Block Interaction
- `place-block` - Place a block at specified coordinates
- `dig-block` - Dig a block at specified coordinates
- `get-block-info` - Get information about a block
- `find-blocks` - Find one or more nearby blocks of a specific type

### Furnace
- `smelt-item` - Smelt items using a furnace-like block

### Entity Interaction
- `find-entity` - Find the nearest entity of a specific type

### Communication
- `send-chat` - Send a chat message in-game
- `read-chat` - Get recent chat messages from players

### Game State
- `detect-gamemode` - Detect the gamemode on game

## Contributing

Feel free to submit pull requests or open issues for improvements. All refactoring commits, functional and test contributions, issues and discussion are greatly appreciated!

To get started with contributing, please see [CONTRIBUTING.md](CONTRIBUTING.md).

---

⭐ If you find this project useful, please consider giving it a star on GitHub! ⭐

Your support helps make this project more visible to other people who might benefit from it.

## Autonomous agent foundation (experimental)

This branch adds a first autonomous-systems layer on top of the existing Mineflayer MCP tools:

- **World observation:** `get-agent-world-state` reports health, hunger, oxygen, position, dimension, inventory, nearby entities and basic hazard flags.
- **Persistent world journal:** `remember-world-fact` and `recall-world-memory` store and search locations, resources, threats, death notes, structures, biome discoveries and plans across server restarts.
- **Survival watchdog:** `start-survival-guard`, `get-survival-guard-status` and `stop-survival-guard` control a conservative local loop. It eats a known-safe food item when hunger is 14 or lower and records death/recovery observations. It does not autonomously fight, mine, build or move.

The journal is written to `.minecraft-agent-memory.json` in the process working directory. Set `MINECRAFT_AGENT_MEMORY` to use a different path. Back up this file if you want to preserve the bot's learned world notes.

### Goal planning and task lifecycle
- `create-agent-goal-plan` - Generate a safety-aware multi-step plan for survival, wood gathering, iron/diamond mining, Netherite progression, exploration, farming, building, storage organization or threat handling.
- `start-agent-task` - Persist one active goal and its ordered steps.
- `start-blueprint-construction` - Validate and persist a bounded JSON blueprint plus anchor as a resumable seven-stage construction task. The connected AI host executes each stage using the existing tools and reports verified evidence.
- `get-agent-task` - Read the latest task after a reconnect or process restart.
- `complete-agent-task-step` - Advance only the current step after the connected AI host reports verification evidence.
- `block-agent-task` / `cancel-agent-task` - Explicitly stop unsafe or unwanted work.
- `report-agent-action-failure` - Record a failure and receive bounded recovery guidance. The server does not blindly repeat a failed action.

### Navigation and exploration utilities
- `navigate-to-waypoint` - Use Mineflayer Pathfinder to travel to a nearby waypoint, with a 128-block maximum leg, survival/threat gates and a timeout. Successful waypoints are journaled.
- `survey-nearby-landmarks` - Find and remember currently loaded nearby resource, utility, farm and structure blocks using the active Minecraft version registry. This is a local survey, not a complete world map or biome classifier.
- `mine-nearby-resources` - Mine a bounded number of nearby exposed ore blocks after checking pickaxe harvest tier, health, hunger, oxygen, nearby hostiles and adjacent lava. Ore approaches time out safely; this tool does not dig tunnels.
- `scan-combat-threats` - List supported nearby hostile mobs with heuristic danger priorities.
- `attack-nearby-hostile` - Issue a small bounded number of melee attacks against a nearby supported hostile, with weapon and survival checks. It never chases and refuses creepers, wardens, ravagers and ghasts.
- `harvest-nearby-crops` - Harvest mature wheat, carrots, potatoes, beetroot and nether wart within eight blocks; replants when a suitable item remains in inventory.
- `plant-nearby-crops` - Plant available crop items on nearby empty farmland or soul sand without tilling or navigating.
- `inspect-storage-container` - Inspect the contents of a nearby chest, trapped chest or barrel.
- `transfer-storage-items` - Deposit or withdraw an exact item name in a bounded quantity from a nearby chest or barrel.
- `scan-farm-animals` - List nearby supported farm animals and their suggested breeding foods.
- `feed-animal-pair` - Issue feeding interactions to two nearby animals of a selected species using supported food already in inventory.
- `preview-blueprint` - Validate a JSON block list, inspect target occupancy and estimate required materials without changing the world.
- `plan-blueprint-materials` - Compare blueprint requirements against inventory and nearby chest/barrel contents, reporting storage transfers needed and remaining shortages without moving items.
- `withdraw-blueprint-materials` - Withdraw exact-name block items from nearby chest/barrel storage into inventory, with survival/threat gates and a 64-item blueprint cap. It does not craft or gather missing resources.
- `gather-nearby-materials` - Safely gather up to eight nearby logs, stone variants, cobblestone, dirt, sand or gravel; approaches with a timeout and reports measured inventory gain after pickup wait.
- `craft-blueprint-materials` - Craft directly craftable blueprint block items from current inventory with a bounded operation count and survival/threat checks; reports remaining shortages. It does not recursively craft ingredients or gather resources.
- `build-blueprint-section` - Place up to 16 existing-inventory blocks from a validated blueprint section, with survival/range/support checks and per-block world-state verification.

**Important limitations:** this remains an experimental MCP coordination layer, not a fully hands-off Minecraft player. The connected AI host still decides which task step to execute and calls the Minecraft tools; reported verification evidence is a host assertion, not independent proof by this server. Advanced combat tactics, dodging, shield management, armor repair/enchantment-aware gear selection, automatic anvil repair, deep/tunnel mining strategy, recursive multi-step ingredient crafting and broad/long-distance resource gathering, advanced blueprint parsing/import formats, rotation/mirroring, scaffold placement and autonomous material gathering, irrigation, soil preparation, crop growth scheduling, automated breeding verification, animal age/cooldown detection, automatic chest sorting and multi-container logistics, full progression automation, full biome mapping and screenshot vision are not implemented. Mineflayer is headless and does not produce a rendered screenshot by itself; screenshot vision needs a separate renderer or screenshot source. Keep a human in the loop and test in a disposable world before using valuable survival worlds.


## Reliability and task-control safeguards

The autonomous upgrade now routes MCP tool execution through a shared `BotActionCoordinator`. Tool calls are serialized to prevent overlapping Mineflayer actions from fighting over movement, equipment, inventory, or containers. The survival watchdog uses the same coordinator. This intentionally trades parallel tool throughput for predictable bot state.

Blocked tasks can be resumed with `resume-agent-task`. Resumption checks the latest world snapshot and refuses when health, hunger, oxygen, or nearby-hostile conditions are unsafe.

Task snapshots are stored separately from the bounded world-event journal. World-memory writes use a recoverable serialized queue and temporary-file rename so a failed write does not permanently poison later writes and readers do not observe a partially written JSON file. Existing version-1 memory files are still read and are upgraded to version 2 on the next write.

`complete-agent-task-step` now checks a concrete live-world predicate before advancing: an exact inventory count, block state at coordinates, proximity to a position, or a health/food threshold. The connected AI host must still select a predicate that actually proves the current plan step; the server verifies the selected observation, not the semantic correctness of the host's choice.

These safeguards are source changes. Build, automated test execution, and live Minecraft behavior must still be confirmed by CI and an in-game integration test.
