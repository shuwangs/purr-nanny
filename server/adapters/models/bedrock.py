"""AWS Bedrock Converse adapter."""

import anyio

from .base import ModelReply, ModelUnavailable


class BedrockModel:
    def __init__(self, client, model_id):
        self.client, self.model_id = client, model_id

    async def complete(self, messages, tools, system):
        # Rebuild the API messages so stored conversations with legacy metadata remain readable.
        conversation = [
            {"role": message["role"], "content": message["content"]}
            for message in messages
        ]

        def invoke():
            return self.client.converse(modelId=self.model_id, system=[{'text':system}],messages=conversation,
                toolConfig={'tools':[{'toolSpec':{'name':tool['name'],'description':tool['description'],'inputSchema':{'json':tool['inputSchema']}}} for tool in tools]},
                inferenceConfig={'maxTokens':1200,'temperature':0})
        try:
            result = await anyio.to_thread.run_sync(invoke)
            blocks = result['output']['message']['content']
            if result.get('stopReason') not in ('end_turn','tool_use','stop_sequence'):
                raise ModelUnavailable('Model did not finish its response')
            return ModelReply(text='\n'.join(block['text'] for block in blocks if 'text' in block),
                calls=[dict(id=block['toolUse']['toolUseId'],name=block['toolUse']['name'],arguments=block['toolUse']['input']) for block in blocks if 'toolUse' in block])
        except ModelUnavailable:
            raise
        except Exception:
            raise ModelUnavailable('Model provider unavailable; retry the same message') from None
