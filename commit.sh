#!/bin/sh
git add -A && git -c user.name="Messenger Sticker Dev" -c user.email="noreply@localhost" commit -q -m "$1" && git log --oneline | head -1
