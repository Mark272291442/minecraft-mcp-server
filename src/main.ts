#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { setupStdioFiltering } from './stdio-filter.js';
import { log } from './logger.js';
import { parseConfig } from './config.js';
import { BotConnection } from './bot-connection.js';
import { ToolFactory } from './tool-factory.js';
import { MessageStore } from './message-store.js';
import { registerPositionTools } from './tools/position-tools.js';
import { registerInventoryTools } from './tools/inventory-tools.js';
import { registerEquipmentTools } from './tools/equipment-tools.js';
import { registerBlockTools } from './tools/block-tools.js';
import { registerEntityTools } from './tools/entity-tools.js';
import { registerChatTools } from './tools/chat-tools.js';
import { registerFlightTools } from './tools/flight-tools.js';
import { registerGameStateTools } from './tools/gamestate-tools.js';
import { registerCraftingTools } from './tools/crafting-tools.js';
import { registerFurnaceTools } from './tools/furnace-tools.js';
import { WorldMemory } from './autonomy/world-memory.js';
import { BotActionCoordinator } from './autonomy/action-coordinator.js';
import { registerAutonomyTools } from './tools/autonomy-tools.js';
import { registerExplorationTools } from './tools/exploration-tools.js';
import { registerMiningTools } from './tools/mining-tools.js';
import { registerCombatTools } from './tools/combat-tools.js';
import { registerFarmingTools } from './tools/farming-tools.js';
import { registerStorageTools } from './tools/storage-tools.js';
import { registerAnimalCareTools } from './tools/animal-care-tools.js';
import { registerBlueprintTools } from './tools/blueprint-tools.js';
import { registerResourceGatheringTools } from './tools/resource-gathering-tools.js';

setupStdioFiltering();

process.on('unhandledRejection', (reason) => {
  log('error', `Unhandled rejection: ${reason}`);
});

process.on('uncaughtException', (error) => {
  log('error', `Uncaught exception: ${error}`);
});

async function main() {
  const config = parseConfig();
  const messageStore = new MessageStore();
  const worldMemory = new WorldMemory();

  const connection = new BotConnection(
    config,
    {
      onLog: log,
      onChatMessage: (username, message) => messageStore.addMessage(username, message)
    }
  );

  connection.connect();

  const server = new McpServer({
    name: "minecraft-mcp-server",
    version: "2.0.4"
  });

  const actionCoordinator = new BotActionCoordinator();
  const factory = new ToolFactory(server, connection, actionCoordinator);
  const getBot = () => connection.getBot()!;

  registerPositionTools(factory, getBot);
  registerInventoryTools(factory, getBot);
  registerEquipmentTools(factory, getBot);
  registerBlockTools(factory, getBot);
  registerEntityTools(factory, getBot);
  registerChatTools(factory, getBot, messageStore);
  registerFlightTools(factory, getBot);
  registerGameStateTools(factory, getBot);
  registerCraftingTools(factory, getBot);
  registerFurnaceTools(factory, getBot);
  registerAutonomyTools(factory, getBot, worldMemory, actionCoordinator);
  registerExplorationTools(factory, getBot, worldMemory);
  registerMiningTools(factory, getBot, worldMemory);
  registerCombatTools(factory, getBot);
  registerFarmingTools(factory, getBot, worldMemory);
  registerStorageTools(factory, getBot, worldMemory);
  registerAnimalCareTools(factory, getBot, worldMemory);
  registerBlueprintTools(factory, getBot, worldMemory);
  registerResourceGatheringTools(factory, getBot, worldMemory);

  process.stdin.on('end', () => {
    connection.cleanup();
    log('info', 'MCP Client has disconnected. Shutting down...');
    process.exit(0);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  log('error', `Fatal error in main(): ${error}`);
  process.exit(1);
});
