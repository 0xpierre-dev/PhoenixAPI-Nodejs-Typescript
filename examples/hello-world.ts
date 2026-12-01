// Prints a summary of your character and its surroundings.
//   node examples/hello-world.ts --port 11111
//   node examples/hello-world.ts --name MyCharacter
import { connectFromArgs } from "./connect.ts";

const client = await connectFromArgs();

try {
  const [{ player, position }, gold, monsters, players, skills] = await Promise.all([
    client.player.getPlayerObjManager(),
    client.inventory.getGold(),
    client.scene.getMonsters(),
    client.scene.getPlayers(),
    client.skills.getSkills(),
  ]);

  console.log(`Hello ${player.name}! (level ${player.level}+${player.champion_level})`);
  console.log(`Map ${player.current_map_id} at (${position.x}, ${position.y}), ${gold} gold`);
  console.log(`${monsters.length} monsters and ${players.length} players around you`);
  console.log(
    `Ready skills: ${skills
      .filter((skill) => skill.is_ready)
      .map((skill) => skill.name)
      .join(", ")}`,
  );
} finally {
  await client.close();
}
