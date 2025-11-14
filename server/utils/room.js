// deterministic private room name for two user ids
function privateRoomName(a, b) {
  if (!a || !b) return null;
  const [first, second] = [a.toString(), b.toString()].sort();
  return `private:${first}_${second}`;
}

module.exports = { privateRoomName };
