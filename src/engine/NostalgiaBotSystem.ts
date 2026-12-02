import { Container } from 'pixi.js';
import type { AssetManifest } from '../types/assets';
import type { AvatarAppearance, FaceExpression, HairColorKey } from '../types/game';
import { HAIR_COLORS } from '../types/game';
import type { FootholdWorld, PhysicsBody } from './FootholdPhysics';
import { PaperDollRenderer } from './PaperDollRenderer';

const RETRO_BOT_NAMES = [
  '灬枫叶未落灬',
  '丶射手村小霸王',
  '☆草莓泡泡糖☆',
  '冰雷老法师',
  '1线收齿轮镖',
  '黑骑士阿哲',
  '丶糖果甜心丶',
  '冒险岛079回忆',
  '玩具城守夜人',
  '天空之城等船',
  '标飞不带镖',
  '海豹靠垫收藏家',
];

const AMBIENT_LINES = [
  '1线自由市场1洞收齿轮镖+++',
  '求好心大佬带废弃都市组队任务！',
  '这首BGM一响起来瞬间回到2009年',
  '刚抽百宝箱出了个海豹靠垫哈哈',
  '有人一起去天空之城看云海吗？',
  '收透明帽子、透明披风，带价M~',
  '挂机听歌中，勿扰 zzZ',
  '你这套点装搭得好好看！',
  '玩具城的积木音乐太治愈啦',
  '刚才在射手村扭蛋十连出金了！',
];

const REACTIVE_SIT_LINES = [
  '借坐旁边一起挂机听歌~',
  '你这张椅子好经典啊！',
  '坐着发呆才是冒险岛终极玩法哈哈',
];

const REACTIVE_OUTFIT_LINES = [
  '哇！换新造型了，超好看！',
  '这波皇家美发没歪啊，羡慕！',
  '079 时尚达人就是你吧~',
];

const BOT_EXPRESSIONS: FaceExpression[] = ['smile', 'wink', 'cheers', 'chu', 'cry'];

function pick<T>(arr: T[]): T | undefined {
  if (!arr.length) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

interface BotAgent {
  name: string;
  doll: PaperDollRenderer;
  body: PhysicsBody;
  archetype: 'sitter' | 'stroller';
  stateTimerMs: number;
  moveDir: -1 | 0 | 1;
  chatCooldownMs: number;
  exprCooldownMs: number;
  exprResetMs: number;
  sitting: boolean;
}

/**
 * Spawns 4~6 nostalgic 079-styled AI bots in each town:
 * ~60% sit on classic chairs hanging out, ~40% stroll & hop around platforms,
 * occasionally showing retro chat bubbles & reacting to the player.
 */
export class NostalgiaBotSystem {
  readonly layer = new Container();
  private bots: BotAgent[] = [];
  private enabled = true;
  private lastWorld: FootholdWorld | null = null;
  private lastManifest: AssetManifest | null = null;
  private maxBots = 5;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.layer.visible = enabled;
    if (enabled && this.bots.length === 0 && this.lastWorld) {
      this.spawnForMap(this.lastWorld, this.lastManifest, this.maxBots);
    }
  }

  spawnForMap(world: FootholdWorld, manifest: AssetManifest | null, maxBots = 5): void {
    this.lastWorld = world;
    this.lastManifest = manifest;
    this.maxBots = maxBots;
    this.clear();
    if (!this.enabled) {
      this.layer.visible = false;
      return;
    }
    const count = maxBots;
    const spots = world.sampleFlatSpots(count);
    if (spots.length === 0) return;

    const usedNames = new Set<string>();

    spots.forEach((spot, idx) => {
      let name = RETRO_BOT_NAMES[idx % RETRO_BOT_NAMES.length];
      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = pick(RETRO_BOT_NAMES) ?? name;
        if (!usedNames.has(candidate)) {
          name = candidate;
          break;
        }
      }
      usedNames.add(name);

      const appearance = this.generateRandomAppearance(manifest);
      const doll = new PaperDollRenderer(appearance, undefined, 'bot');
      doll.setDisplayName(name, true);

      const archetype: 'sitter' | 'stroller' = idx < 3 ? 'sitter' : 'stroller';
      const facing: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      doll.setFacing(facing);
      if (archetype === 'sitter') {
        doll.setPose('sit');
      }

      const px = world.worldToPixel(spot.x, spot.y);
      doll.root.x = Math.round(px.x);
      doll.root.y = Math.round(px.y);
      this.layer.addChild(doll.root);

      this.bots.push({
        name,
        doll,
        body: {
          x: spot.x,
          y: spot.y,
          vx: 0,
          vy: 0,
          facing,
          onGround: true,
          footholdId: spot.fh.id,
          onLadder: null,
          dropThroughUntil: 0,
          airJumpsUsed: 0,
        },
        archetype,
        stateTimerMs: 1500 + Math.random() * 4000,
        moveDir: 0,
        chatCooldownMs: 4000 + Math.random() * 14000,
        exprCooldownMs: 5000 + Math.random() * 10000,
        exprResetMs: 0,
        sitting: archetype === 'sitter',
      });
    });

    this.layer.visible = this.enabled;
  }

  private generateRandomAppearance(manifest: AssetManifest | null): AvatarAppearance {
    const skin = pick(manifest?.skins ?? []);
    const hair = pick(manifest?.items.hair ?? []);
    const face = pick(manifest?.items.face ?? []);
    const cap = pick(manifest?.items.cap ?? []);
    const longcoat = pick(manifest?.items.longcoat ?? []);
    const coat = pick(manifest?.items.coat ?? []);
    const pants = pick(manifest?.items.pants ?? []);
    const cape = pick(manifest?.items.cape ?? []);
    const shoes = pick(manifest?.items.shoes ?? []);
    const weapon = pick(manifest?.items.weapon ?? []);
    const chair = pick(manifest?.chairs ?? []);
    const colorEntry = pick(HAIR_COLORS);

    const useOverall = Boolean(longcoat) && (Math.random() < 0.65 || !coat);

    return {
      skinId: skin?.id ?? 2000,
      hairId: hair?.id ?? 30000,
      hairColor: (colorEntry?.key ?? 'black') as HairColorKey,
      faceId: face?.id ?? 20000,
      equips: {
        cap: cap && Math.random() < 0.6 ? cap.id : undefined,
        longcoat: useOverall ? longcoat?.id : undefined,
        coat: !useOverall ? coat?.id : undefined,
        pants: !useOverall ? pants?.id : undefined,
        cape: cape && Math.random() < 0.65 ? cape.id : undefined,
        shoes: shoes?.id,
        weapon: weapon && Math.random() < 0.55 ? weapon.id : undefined,
      },
      chairId: chair?.id ?? 3010000,
    };
  }

  reactToPlayer(event: 'sit' | 'outfit', playerX: number, playerY: number): void {
    if (!this.enabled || this.bots.length === 0) return;
    // Find nearest bot within 380px
    let nearest: BotAgent | null = null;
    let bestDist = 380;
    for (const bot of this.bots) {
      const dist = Math.hypot(bot.body.x - playerX, bot.body.y - playerY);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = bot;
      }
    }
    if (!nearest) return;
    const pool = event === 'sit' ? REACTIVE_SIT_LINES : REACTIVE_OUTFIT_LINES;
    const line = pick(pool);
    if (line) {
      nearest.doll.showChatBubble(line, 4200);
      nearest.doll.setExpression('cheers');
      nearest.exprResetMs = 3000;
      nearest.chatCooldownMs = 12000 + Math.random() * 8000;
    }
  }

  update(world: FootholdWorld, deltaMs: number, nowMs: number): void {
    if (!this.enabled) return;
    const dt = deltaMs / 1000;

    for (const bot of this.bots) {
      // Ambient chat bubbles
      bot.chatCooldownMs -= deltaMs;
      if (bot.chatCooldownMs <= 0) {
        const line = pick(AMBIENT_LINES);
        if (line) bot.doll.showChatBubble(line, 4500);
        bot.chatCooldownMs = 11000 + Math.random() * 18000;
      }

      // Random facial expressions
      if (bot.exprResetMs > 0) {
        bot.exprResetMs -= deltaMs;
        if (bot.exprResetMs <= 0) {
          bot.doll.setExpression('default');
        }
      } else {
        bot.exprCooldownMs -= deltaMs;
        if (bot.exprCooldownMs <= 0) {
          bot.doll.setExpression(pick(BOT_EXPRESSIONS) ?? 'smile');
          bot.exprResetMs = 2600;
          bot.exprCooldownMs = 7000 + Math.random() * 12000;
        }
      }

      // Movement for strollers
      if (bot.archetype === 'stroller') {
        bot.stateTimerMs -= deltaMs;
        let jumpJustPressed = false;
        if (bot.stateTimerMs <= 0) {
          const roll = Math.random();
          if (roll < 0.35) {
            bot.moveDir = 0;
            bot.stateTimerMs = 2000 + Math.random() * 3500;
          } else if (roll < 0.67) {
            bot.moveDir = -1;
            bot.stateTimerMs = 1500 + Math.random() * 3000;
          } else {
            bot.moveDir = 1;
            bot.stateTimerMs = 1500 + Math.random() * 3000;
          }
          if (bot.moveDir !== 0 && Math.random() < 0.22) {
            jumpJustPressed = true;
          }
        }

        // Turn around smoothly near foothold edges so bots stay on scenic platforms
        if (bot.body.footholdId !== null && bot.moveDir !== 0) {
          const fh = world.footholdsById.get(bot.body.footholdId);
          if (fh) {
            if (bot.moveDir === -1 && bot.body.x < fh.x1 + 14 && !fh.prev) {
              bot.moveDir = 1;
            } else if (bot.moveDir === 1 && bot.body.x > fh.x2 - 14 && !fh.next) {
              bot.moveDir = -1;
            }
          }
        }

        world.stepBody(
          bot.body,
          {
            left: bot.moveDir === -1,
            right: bot.moveDir === 1,
            up: false,
            down: false,
            jumpJustPressed,
            canDoubleJump: false,
          },
          dt * 0.68, // relaxed strolling pace
          nowMs,
        );

        bot.doll.setFacing(bot.body.facing);
        if (!bot.body.onGround) {
          bot.doll.setPose('jump');
        } else if (bot.moveDir !== 0) {
          bot.doll.setPose(bot.doll.getWalkPose());
        } else {
          bot.doll.setPose(bot.doll.getStandPose());
        }
      }

      const px = world.worldToPixel(bot.body.x, bot.body.y);
      bot.doll.root.x = Math.round(px.x);
      bot.doll.root.y = Math.round(px.y);
      bot.doll.update(deltaMs);
    }
  }

  clear(): void {
    for (const bot of this.bots) {
      bot.doll.destroy();
    }
    this.bots = [];
    this.layer.removeChildren();
  }

  destroy(): void {
    this.lastWorld = null;
    this.lastManifest = null;
    this.clear();
    this.layer.destroy({ children: true });
  }
}
