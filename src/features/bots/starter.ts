/** The SDK is not on PyPI yet, so it is installed from its repository. */
export const INSTALL_SDK = "pip install git+https://github.com/PufferBlow/pypufferblow";

/** A whole bot with one slash command, to paste into a file and run. */
export const starterCode = (origin: string, token = "the bot's token") => `import random
from pypufferblow import Bot, BotOptions

bot = Bot(BotOptions(instance=${JSON.stringify(origin)}, token=${JSON.stringify(token)}))

@bot.slash("roll", description="Roll a die")
def roll(ctx, sides: int = 6):
    ctx.reply(f"You rolled {random.randint(1, sides)}")

bot.run()
`;
