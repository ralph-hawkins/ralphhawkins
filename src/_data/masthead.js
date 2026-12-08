// The name in the site header. One string: base.njk reads masthead.name and
// never writes the name itself.
//
// Not keyed `hero`. Front matter used `hero: false` to drop the header, and a
// global under the same name would have collided with it.
module.exports = {
  name: "Ralph Hawkins",
};
