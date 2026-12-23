import Group from "./group-model.js";
import { ReadPreference } from "mongodb";

function get(threadId) {
  return Group.findOne({ threadId }).read(ReadPreference.NEAREST).exec();
}

function create(threadId, serviceUrl) {
  return Group.findOneAndUpdate(
    { threadId },
    { $set: { serviceUrl } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  ).exec();
}

function remove(threadId) {
  return Group.findOneAndDelete({ threadId });
}

export default {
  get,
  create,
  remove,
};
